import { NextRequest, NextResponse } from "next/server";
import {
  confirmStudentPayment,
  type CreateStudentLeadInput,
} from "@/lib/db";

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

export async function POST(request: NextRequest) {
  try {
    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey) {
      return NextResponse.json(
        { error: "Paystack secret key is not configured." },
        { status: 500 }
      );
    }

    const body = await request.json();
    const reference = cleanText(body?.reference, 140);
    if (!reference) {
      return NextResponse.json(
        { error: "Paystack reference is required." },
        { status: 400 }
      );
    }

    const verifyRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(
        reference
      )}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
        cache: "no-store",
      }
    );

    const json = await verifyRes.json();
    if (!verifyRes.ok || !json?.status || json?.data?.status !== "success") {
      return NextResponse.json(
        {
          error:
            json?.data?.gateway_response ||
            json?.message ||
            "Transaction could not be verified as successful.",
        },
        { status: 400 }
      );
    }

    const amountNaira = Math.round(Number(json.data.amount || 0) / 100);
    const meta = (json.data.metadata || {}) as Record<string, unknown>;
    const studentId =
      cleanText(meta.studentId ?? body?.studentId, 60) ||
      `JHF-${reference.slice(-8)}`;
    const purpose =
      cleanText(meta.purpose ?? body?.purpose, 30) === "tuition"
        ? "tuition"
        : "registration";

    const programmeTitle =
      cleanText(meta.programme ?? body?.programmeTitle, 180) ||
      "Academy Training Programme";

    const fallbackProfile: CreateStudentLeadInput = {
      studentId,
      paystackReference: cleanText(json.data.reference, 140) || reference,
      fullName:
        cleanText(meta.fullName ?? body?.fullName, 140) ||
        "Academy Student",
      phoneNumber:
        cleanText(meta.phoneNumber ?? body?.phoneNumber, 40) || "Not provided",
      emailAddress:
        cleanText(
          meta.emailAddress ?? body?.emailAddress ?? json.data.customer?.email,
          160
        ) || "",
      guardianName:
        cleanText(meta.guardianName ?? body?.guardianName, 140) ||
        "Not provided",
      guardianPhone:
        cleanText(meta.guardianPhone ?? body?.guardianPhone, 40) ||
        "Not provided",
      heardAbout: cleanText(meta.heardAbout ?? body?.heardAbout, 120) || "",
      trainingMode:
        cleanText(meta.trainingMode ?? body?.trainingMode, 20) === "hybrid" ||
        programmeTitle.toLowerCase().includes("hybrid")
          ? "hybrid"
          : "physical",
      programmeId:
        cleanText(meta.programmeId ?? body?.programmeId, 60) || "foundational",
      programmeTitle,
      programmeFeeNaira: Math.max(
        0,
        Math.round(Number(meta.programmeFeeNaira ?? body?.programmeFeeNaira ?? 0))
      ),
      wantsAccommodation: Boolean(
        meta.wantsAccommodation ?? body?.wantsAccommodation
      ),
      electronicSignature:
        cleanText(meta.electronicSignature ?? body?.electronicSignature, 140) ||
        "",
      registrationDate:
        cleanText(meta.registrationDate ?? body?.registrationDate, 40) ||
        new Date().toISOString().split("T")[0],
    };

    const updated = await confirmStudentPayment({
      studentId,
      payment: {
        reference: cleanText(json.data.reference, 140) || reference,
        purpose,
        amountNaira,
        paidAt: cleanText(json.data.paid_at, 60) || new Date().toISOString(),
        channel: cleanText(json.data.channel, 40) || "paystack",
        description:
          cleanText(body?.description, 220) ||
          (purpose === "registration"
            ? `Student Registration (${programmeTitle})`
            : `Tuition Payment (${programmeTitle})`),
      },
      fallbackProfile,
    });

    return NextResponse.json({
      success: true,
      registration: updated,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to confirm student registration payment.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
