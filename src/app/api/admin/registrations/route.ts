import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";
import {
  getStorageMode,
  listStudentRegistrations,
  updateStudentRegistration,
  type StudentRegistrationStatus,
} from "@/lib/db";

const VALID_STATUSES: StudentRegistrationStatus[] = [
  "pending_payment",
  "registered",
  "tuition_started",
  "fully_paid",
  "graduated",
  "archived",
];

export async function GET() {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const registrations = await listStudentRegistrations();
    return NextResponse.json({
      registrations,
      storageMode: getStorageMode(),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Database query failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const id = Number(body?.id);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json(
        { error: "Invalid registration ID." },
        { status: 400 }
      );
    }

    const patch: {
      status?: StudentRegistrationStatus;
      isStarred?: boolean;
      adminNotes?: string;
    } = {};

    if (typeof body?.status === "string") {
      if (!VALID_STATUSES.includes(body.status as StudentRegistrationStatus)) {
        return NextResponse.json(
          { error: "Invalid status value." },
          { status: 400 }
        );
      }
      patch.status = body.status as StudentRegistrationStatus;
    }

    if (typeof body?.isStarred === "boolean") {
      patch.isStarred = body.isStarred;
    }

    if (typeof body?.adminNotes === "string") {
      patch.adminNotes = body.adminNotes.slice(0, 3000);
    }

    const updated = await updateStudentRegistration(id, patch);
    if (!updated) {
      return NextResponse.json(
        { error: "Student registration not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ registration: updated });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to update student registration.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
