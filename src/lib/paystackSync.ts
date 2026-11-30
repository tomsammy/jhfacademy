import {
  confirmStudentPayment,
  createStudentRegistrationLead,
  type CreateStudentLeadInput,
} from "@/lib/db";

interface RawPaystackTx {
  id?: number;
  reference?: string;
  status?: string;
  amount?: number;
  channel?: string | null;
  paid_at?: string | null;
  created_at?: string;
  customer?: {
    email?: string | null;
  } | null;
  metadata?: unknown;
}

function parseMetadata(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  if (typeof raw === "object") {
    return raw as Record<string, unknown>;
  }
  return {};
}

function cleanStr(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

function inferProgramme(rawTitle: string): {
  programmeId: string;
  programmeTitle: string;
  programmeFeeNaira: number;
  trainingMode: "physical" | "hybrid";
} {
  const normalized = rawTitle.toLowerCase();
  const isHybrid = normalized.includes("hybrid");

  if (normalized.includes("foundational") || normalized.includes("foundation")) {
    return {
      programmeId: "foundational",
      programmeTitle: rawTitle || "Foundational Class",
      programmeFeeNaira: 150000,
      trainingMode: isHybrid ? "hybrid" : "physical",
    };
  }
  if (normalized.includes("intermediate")) {
    return {
      programmeId: "intermediate",
      programmeTitle: rawTitle || "Intermediate Class",
      programmeFeeNaira: 150000,
      trainingMode: isHybrid ? "hybrid" : "physical",
    };
  }
  if (normalized.includes("advanced")) {
    return {
      programmeId: "advanced",
      programmeTitle: rawTitle || "Advanced Class",
      programmeFeeNaira: 200000,
      trainingMode: isHybrid ? "hybrid" : "physical",
    };
  }
  if (normalized.includes("male")) {
    return {
      programmeId: "male-fashion",
      programmeTitle: rawTitle || "Male Fashion Design",
      programmeFeeNaira: 200000,
      trainingMode: isHybrid ? "hybrid" : "physical",
    };
  }
  if (normalized.includes("full") || normalized.includes("9-month")) {
    return {
      programmeId: "full-programme",
      programmeTitle: rawTitle || "9-Month Full Programme",
      programmeFeeNaira: 450000,
      trainingMode: isHybrid ? "hybrid" : "physical",
    };
  }

  return {
    programmeId: "other",
    programmeTitle: rawTitle || "Academy Programme",
    programmeFeeNaira: 0,
    trainingMode: isHybrid ? "hybrid" : "physical",
  };
}

function isSyntheticTestRecord(
  email: string,
  fullName: string,
  studentId: string
): boolean {
  const lowerEmail = email.toLowerCase();
  const lowerName = fullName.toLowerCase();
  if (studentId === "JHF-2026-2634") return true;
  if (lowerEmail === "zainab.qa@example.com") return true;
  if (lowerEmail === "ghdhgfh@ghhdf.com") return true;
  if (lowerName.includes("zainab adeyemi qa")) return true;
  if (lowerName === "erufhuhrehkj") return true;
  return false;
}

export interface PaystackSyncSummary {
  studentsSynced: number;
  paymentsConfirmed: number;
}

/**
 * Queries Paystack transactions and idempotently imports/updates all Academy
 * student registrations (including historical registrations and tuition fees
 * completed before backend DB logging was enabled).
 */
export async function syncHistoricalPaystackRegistrations(): Promise<PaystackSyncSummary> {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim() || "";
  if (!secretKey) {
    return { studentsSynced: 0, paymentsConfirmed: 0 };
  }

  const res = await fetch("https://api.paystack.co/transaction?perPage=100", {
    headers: { Authorization: `Bearer ${secretKey}` },
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Paystack returned HTTP ${res.status}`);
  }

  const payload = await res.json();
  const rawList: RawPaystackTx[] = Array.isArray(payload?.data)
    ? payload.data
    : [];

  // Process chronologically (oldest first) so registration lead comes before tuition
  const chronological = [...rawList].reverse();

  interface Bucket {
    studentId: string;
    profile: CreateStudentLeadInput;
    successfulPayments: Array<{
      reference: string;
      purpose: "registration" | "tuition";
      amountNaira: number;
      paidAt: string;
      channel: string;
      description: string;
    }>;
  }

  const byStudent = new Map<string, Bucket>();

  for (const tx of chronological) {
    const meta = parseMetadata(tx.metadata);
    const metaPurpose = cleanStr(meta.purpose);

    // Skip Hangout event payments
    if (metaPurpose === "hangout-2027") continue;

    const studentId = cleanStr(meta.studentId);
    if (!studentId || !studentId.toUpperCase().startsWith("JHF-")) continue;

    const fullName = cleanStr(meta.fullName);
    const customerEmail = cleanStr(tx.customer?.email);
    const emailFromMeta = cleanStr(meta.emailAddress);
    const cleanEmail =
      emailFromMeta ||
      (customerEmail && !customerEmail.toLowerCase().endsWith("@jhfacademy.com.ng")
        ? customerEmail
        : "");

    if (isSyntheticTestRecord(customerEmail || cleanEmail, fullName, studentId)) {
      continue;
    }

    const rawProgramme =
      cleanStr(meta.programme) ||
      cleanStr(metaPurpose.replace(/\s*tuition$/i, ""));
    const inferred = inferProgramme(rawProgramme);

    const metaMode = cleanStr(meta.trainingMode).toLowerCase();
    const trainingMode: "physical" | "hybrid" =
      metaMode === "hybrid" ? "hybrid" : inferred.trainingMode;

    const programmeId = cleanStr(meta.programmeId) || inferred.programmeId;
    const explicitFee = Number(meta.programmeFeeNaira || 0);
    const programmeFeeNaira =
      explicitFee > 0 ? explicitFee : inferred.programmeFeeNaira;

    const createdAt = cleanStr(tx.created_at) || new Date().toISOString();
    const registrationDate =
      cleanStr(meta.registrationDate) || createdAt.slice(0, 10);

    const existing = byStudent.get(studentId);
    const candidateProfile: CreateStudentLeadInput = {
      studentId,
      paystackReference: cleanStr(tx.reference),
      fullName: fullName || existing?.profile.fullName || studentId,
      phoneNumber: cleanStr(meta.phoneNumber) || existing?.profile.phoneNumber || "",
      emailAddress: cleanEmail || existing?.profile.emailAddress || "",
      guardianName: cleanStr(meta.guardianName) || existing?.profile.guardianName || "",
      guardianPhone:
        cleanStr(meta.guardianPhone) || existing?.profile.guardianPhone || "",
      heardAbout: cleanStr(meta.heardAbout) || existing?.profile.heardAbout || "",
      trainingMode:
        existing?.profile.trainingMode === "hybrid" ? "hybrid" : trainingMode,
      programmeId:
        existing?.profile.programmeId && existing.profile.programmeId !== "other"
          ? existing.profile.programmeId
          : programmeId,
      programmeTitle:
        cleanStr(meta.programme) ||
        existing?.profile.programmeTitle ||
        inferred.programmeTitle,
      programmeFeeNaira:
        programmeFeeNaira > 0
          ? programmeFeeNaira
          : existing?.profile.programmeFeeNaira || 0,
      wantsAccommodation:
        Boolean(meta.wantsAccommodation || meta.accommodationIncluded) ||
        Boolean(existing?.profile.wantsAccommodation),
      electronicSignature:
        cleanStr(meta.electronicSignature) ||
        existing?.profile.electronicSignature ||
        fullName,
      registrationDate:
        cleanStr(meta.registrationDate) ||
        existing?.profile.registrationDate ||
        registrationDate,
      createdAt: existing?.profile.createdAt || createdAt,
    };

    const bucket: Bucket = existing || {
      studentId,
      profile: candidateProfile,
      successfulPayments: [],
    };
    bucket.profile = candidateProfile;

    if (tx.status === "success" && tx.reference) {
      const amountNaira = Math.round(Number(tx.amount || 0) / 100);
      const isReg =
        metaPurpose.toLowerCase() === "registration" ||
        (amountNaira === 10000 &&
          !metaPurpose.toLowerCase().includes("tuition") &&
          cleanStr(meta.paymentType) !== "direct-custom-amount");

      const note = cleanStr(meta.note);
      const description = isReg
        ? "Registration Fee (₦10,000)"
        : note
        ? `${cleanStr(metaPurpose) || "Tuition Payment"} (${note})`
        : cleanStr(metaPurpose) || "Tuition Payment";

      bucket.successfulPayments.push({
        reference: cleanStr(tx.reference),
        purpose: isReg ? "registration" : "tuition",
        amountNaira,
        paidAt: cleanStr(tx.paid_at) || createdAt,
        channel: cleanStr(tx.channel) || "paystack",
        description,
      });
    }

    byStudent.set(studentId, bucket);
  }

  let studentsSynced = 0;
  let paymentsConfirmed = 0;

  for (const bucket of byStudent.values()) {
    await createStudentRegistrationLead(bucket.profile);
    studentsSynced += 1;

    for (const payment of bucket.successfulPayments) {
      await confirmStudentPayment({
        studentId: bucket.studentId,
        payment,
        fallbackProfile: bucket.profile,
      });
      paymentsConfirmed += 1;
    }
  }

  return { studentsSynced, paymentsConfirmed };
}
