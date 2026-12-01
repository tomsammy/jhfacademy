import { NextRequest, NextResponse } from "next/server";
import { findStudentRegistrationForPortal } from "@/lib/db";
import { syncHistoricalPaystackRegistrations } from "@/lib/paystackSync";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const phoneNumber = String(body?.phoneNumber || "").trim();
    const studentIdOrName = String(
      body?.studentIdOrName || body?.studentId || ""
    ).trim();

    if (phoneNumber.replace(/\D/g, "").length < 7) {
      return NextResponse.json(
        { error: "Please enter the Phone Number you registered with." },
        { status: 400 }
      );
    }

    if (studentIdOrName.length < 3) {
      return NextResponse.json(
        {
          error:
            "Please enter your Student ID (e.g. JHF-2026-8603) or your Surname / First Name.",
        },
        { status: 400 }
      );
    }

    try {
      await syncHistoricalPaystackRegistrations();
    } catch (syncError) {
      console.error("Student portal Paystack sync warning:", syncError);
    }

    const record = await findStudentRegistrationForPortal({
      phoneNumber,
      studentIdOrName,
    });

    if (!record) {
      return NextResponse.json(
        {
          error:
            "We could not find a matching student record with those details. Please double-check your phone number and Student ID (or Surname), or chat with admissions on WhatsApp.",
        },
        { status: 404 }
      );
    }

    const totalTuition = Number(record.programmeFeeNaira || 0);
    const tuitionPaid = Number(record.tuitionPaidNaira || 0);
    const remainingBalanceNaira =
      totalTuition > 0 ? Math.max(0, totalTuition - tuitionPaid) : 0;

    return NextResponse.json({
      student: {
        studentId: record.studentId,
        fullName: record.fullName,
        phoneNumber: record.phoneNumber,
        emailAddress: record.emailAddress,
        guardianName: record.guardianName,
        guardianPhone: record.guardianPhone,
        trainingMode: record.trainingMode,
        programmeId: record.programmeId,
        programmeTitle: record.programmeTitle,
        programmeFeeNaira: totalTuition,
        wantsAccommodation: record.wantsAccommodation,
        electronicSignature: record.electronicSignature,
        registrationDate: record.registrationDate,
        regFeePaidNaira: record.regFeePaidNaira,
        tuitionPaidNaira: tuitionPaid,
        remainingBalanceNaira,
        payments: record.payments,
        status: record.status,
        createdAt: record.createdAt,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load student portal record.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
