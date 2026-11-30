import { NextRequest, NextResponse } from "next/server";
import { createStudentRegistrationLead } from "@/lib/db";

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const studentId = cleanText(body?.studentId, 60);
    const paystackReference = cleanText(body?.reference, 140);
    const fullName = cleanText(body?.fullName, 140);
    const phoneNumber = cleanText(body?.phoneNumber, 40);
    const emailAddress = cleanText(body?.emailAddress, 160);
    const guardianName = cleanText(body?.guardianName, 140);
    const guardianPhone = cleanText(body?.guardianPhone, 40);
    const heardAbout = cleanText(body?.heardAbout, 120);
    const trainingMode = body?.trainingMode === "hybrid" ? "hybrid" : "physical";
    const programmeId = cleanText(body?.programmeId, 60) || "foundational";
    const programmeTitle = cleanText(body?.programmeTitle, 180);
    const programmeFeeNaira = Math.max(
      0,
      Math.round(Number(body?.programmeFeeNaira || 0))
    );
    const wantsAccommodation = Boolean(body?.wantsAccommodation);
    const electronicSignature = cleanText(body?.electronicSignature, 140);
    const registrationDate =
      cleanText(body?.registrationDate, 40) ||
      new Date().toISOString().split("T")[0];

    if (!studentId || !fullName || !phoneNumber || !programmeTitle) {
      return NextResponse.json(
        {
          error:
            "Student ID, full name, phone number, and programme title are required.",
        },
        { status: 400 }
      );
    }

    const record = await createStudentRegistrationLead({
      studentId,
      paystackReference,
      fullName,
      phoneNumber,
      emailAddress,
      guardianName,
      guardianPhone,
      heardAbout,
      trainingMode,
      programmeId,
      programmeTitle,
      programmeFeeNaira,
      wantsAccommodation,
      electronicSignature,
      registrationDate,
    });

    return NextResponse.json({ success: true, registration: record }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to save student registration lead.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
