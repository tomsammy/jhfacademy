"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  BookOpen,
  Check,
  CheckCircle2,
  CreditCard,
  GraduationCap,
  LogOut,
  MessageCircle,
  Printer,
  RefreshCw,
  ScrollText,
  Search,
  ShieldCheck,
  User,
  Wallet,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import {
  ADDITIONAL_FEES,
  SCHOOL_RULES,
  SITE_CONFIG,
  TRAINING_PROGRAMS,
  buildWhatsAppUrl,
} from "@/data/siteData";
import type { StudentPaymentEntry, StudentRegistrationStatus } from "@/lib/db";

interface StudentPortalRecord {
  studentId: string;
  fullName: string;
  phoneNumber: string;
  emailAddress: string;
  guardianName: string;
  guardianPhone: string;
  trainingMode: "physical" | "hybrid";
  programmeId: string;
  programmeTitle: string;
  programmeFeeNaira: number;
  wantsAccommodation: boolean;
  electronicSignature: string;
  registrationDate: string;
  regFeePaidNaira: number;
  tuitionPaidNaira: number;
  remainingBalanceNaira: number;
  payments: StudentPaymentEntry[];
  status: StudentRegistrationStatus;
  createdAt: string;
}

const PORTAL_SESSION_KEY = "jhf_student_portal_session_v1";
const PORTAL_PENDING_KEY = "jhf_student_portal_pending_v1";

const STATUS_BADGES: Record<
  StudentRegistrationStatus,
  { label: string; className: string }
> = {
  pending_payment: {
    label: "Pending ₦10k Registration Fee",
    className: "border-amber-200 bg-amber-100 text-amber-900",
  },
  registered: {
    label: "Admitted (₦10k Registration Paid)",
    className: "border-blue-200 bg-blue-100 text-blue-900",
  },
  tuition_started: {
    label: "Active Student • Part Tuition Paid",
    className: "border-purple-200 bg-purple-100 text-brand-purple",
  },
  fully_paid: {
    label: "Fully Paid • Tuition Cleared",
    className: "border-emerald-200 bg-emerald-100 text-emerald-900",
  },
  graduated: {
    label: "Graduated",
    className: "border-teal-200 bg-teal-100 text-teal-900",
  },
  archived: {
    label: "Archived",
    className: "border-zinc-200 bg-zinc-100 text-zinc-700",
  },
};

function formatNaira(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return "₦0";
  return `₦${Math.round(amount).toLocaleString("en-NG")}`;
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-NG", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function StudentPortalInner() {
  const searchParams = useSearchParams();

  const [phoneInput, setPhoneInput] = useState("");
  const [identifierInput, setIdentifierInput] = useState("");
  const [student, setStudent] = useState<StudentPortalRecord | null>(null);
  const [loadingLookup, setLoadingLookup] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [amountInput, setAmountInput] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [payingMode, setPayingMode] = useState<"tuition" | "registration">(
    "tuition"
  );
  const [isProcessing, setIsProcessing] = useState(false);
  const [paystackReady, setPaystackReady] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentSuccess, setPaymentSuccess] = useState<string | null>(null);

  const lookupStudent = useCallback(
    async (phone: string, idOrName: string, silent = false) => {
      if (!silent) {
        setLoadingLookup(true);
        setLookupError(null);
      }
      try {
        const res = await fetch("/api/portal/student", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phoneNumber: phone,
            studentIdOrName: idOrName,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.student) {
          if (!silent) {
            setLookupError(
              data?.error || "Could not find a matching student record."
            );
          }
          return null;
        }

        const record = data.student as StudentPortalRecord;
        setStudent(record);
        setEmailInput(record.emailAddress || "");
        if (record.regFeePaidNaira <= 0 && record.status === "pending_payment") {
          setPayingMode("registration");
          setAmountInput(String(ADDITIONAL_FEES.registrationFee));
        } else {
          setPayingMode("tuition");
          setAmountInput(
            record.remainingBalanceNaira > 0
              ? String(record.remainingBalanceNaira)
              : ""
          );
        }

        try {
          sessionStorage.setItem(
            PORTAL_SESSION_KEY,
            JSON.stringify({ phoneNumber: phone, studentIdOrName: record.studentId })
          );
        } catch {
          // Ignore storage error
        }

        return record;
      } catch {
        if (!silent) {
          setLookupError("Network error while checking your student record.");
        }
        return null;
      } finally {
        if (!silent) setLoadingLookup(false);
      }
    },
    []
  );

  const verifyAndConfirmReference = useCallback(
    async (
      reference: string,
      pendingMeta?: {
        phoneNumber?: string;
        studentId?: string;
        fullName?: string;
        emailAddress?: string;
        purpose?: "registration" | "tuition";
        description?: string;
        programmeTitle?: string;
      }
    ) => {
      setIsProcessing(true);
      setPaymentError(null);
      try {
        const verifyRes = await fetch(
          `/api/paystack/verify?reference=${encodeURIComponent(reference)}`
        );
        const verifyData = await verifyRes.json();
        if (!verifyRes.ok || !verifyData.status) {
          setPaymentError(
            verifyData.message || "Could not verify Paystack payment yet."
          );
          return;
        }

        const txMeta = verifyData.data?.metadata ?? {};
        const targetStudentId =
          pendingMeta?.studentId || txMeta.studentId || student?.studentId || "";
        const targetPhone =
          pendingMeta?.phoneNumber || txMeta.phoneNumber || student?.phoneNumber || "";
        const targetPurpose =
          pendingMeta?.purpose ||
          (String(txMeta.purpose || "")
            .toLowerCase()
            .includes("registration")
            ? "registration"
            : "tuition");

        if (targetStudentId) {
          await fetch("/api/registrations/confirm", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              reference,
              studentId: targetStudentId,
              purpose: targetPurpose,
              description:
                pendingMeta?.description ||
                (targetPurpose === "registration"
                  ? "Registration Fee (₦10,000)"
                  : `${
                      pendingMeta?.programmeTitle ||
                      student?.programmeTitle ||
                      "Course Tuition"
                    } Balance Payment`),
              fullName: pendingMeta?.fullName || txMeta.fullName || student?.fullName,
              phoneNumber: targetPhone,
              emailAddress:
                pendingMeta?.emailAddress || txMeta.emailAddress || emailInput,
              programmeTitle:
                pendingMeta?.programmeTitle || student?.programmeTitle,
            }),
          });
        }

        if (targetPhone && targetStudentId) {
          await lookupStudent(targetPhone, targetStudentId, true);
        }

        setNoteInput("");
        setPaymentSuccess(
          `Payment of ${formatNaira(
            Number(verifyData.data?.amountNaira || 0)
          )} verified and credited to your student account!`
        );

        if (typeof window !== "undefined") {
          const url = new URL(window.location.href);
          url.searchParams.delete("reference");
          url.searchParams.delete("trxref");
          window.history.replaceState({}, "", url.toString());
        }
      } catch {
        setPaymentError("Network error while verifying your Paystack payment.");
      } finally {
        setIsProcessing(false);
      }
    },
    [emailInput, lookupStudent, student]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (window.PaystackPop) {
      setPaystackReady(true);
    } else {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src="https://js.paystack.co/v1/inline.js"]'
      );
      if (existing) {
        existing.addEventListener("load", () => setPaystackReady(true));
      } else {
        const script = document.createElement("script");
        script.src = "https://js.paystack.co/v1/inline.js";
        script.async = true;
        script.onload = () => setPaystackReady(true);
        document.body.appendChild(script);
      }
    }

    const qStudentId = searchParams.get("studentId") || "";
    const qPhone = searchParams.get("phone") || "";
    const qRef = searchParams.get("reference") || searchParams.get("trxref") || "";

    if (qStudentId) setIdentifierInput(qStudentId);
    if (qPhone) setPhoneInput(qPhone);

    const hydrate = async () => {
      let sessionPhone = qPhone;
      let sessionId = qStudentId;
      try {
        const raw = sessionStorage.getItem(PORTAL_SESSION_KEY);
        if (raw && (!sessionPhone || !sessionId)) {
          const parsed = JSON.parse(raw) as {
            phoneNumber?: string;
            studentIdOrName?: string;
          };
          sessionPhone = sessionPhone || parsed.phoneNumber || "";
          sessionId = sessionId || parsed.studentIdOrName || "";
        }
      } catch {
        // Ignore
      }

      if (sessionPhone && sessionId) {
        setPhoneInput(sessionPhone);
        setIdentifierInput(sessionId);
        await lookupStudent(sessionPhone, sessionId, false);
      }

      if (qRef) {
        let pendingMeta: Record<string, string> = {};
        try {
          const rawPending = localStorage.getItem(PORTAL_PENDING_KEY);
          if (rawPending) pendingMeta = JSON.parse(rawPending);
          localStorage.removeItem(PORTAL_PENDING_KEY);
        } catch {
          // Ignore
        }
        await verifyAndConfirmReference(qRef, {
          phoneNumber: pendingMeta.phoneNumber || sessionPhone,
          studentId: pendingMeta.studentId || sessionId,
          fullName: pendingMeta.fullName,
          emailAddress: pendingMeta.emailAddress,
          purpose:
            pendingMeta.purpose === "registration" ? "registration" : "tuition",
          description: pendingMeta.description,
          programmeTitle: pendingMeta.programmeTitle,
        });
      }
    };

    void hydrate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const numericAmount = useMemo(() => {
    const cleaned = amountInput.replace(/,/g, "").trim();
    const n = Number(cleaned);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  }, [amountInput]);

  const progressPct = useMemo(() => {
    if (!student || student.programmeFeeNaira <= 0) return 0;
    return Math.min(
      100,
      Math.round((student.tuitionPaidNaira / student.programmeFeeNaira) * 100)
    );
  }, [student]);

  const matchedProgram = useMemo(() => {
    if (!student) return null;
    const byId = TRAINING_PROGRAMS.find((p) => p.id === student.programmeId);
    if (byId) return byId;
    const titleLower = student.programmeTitle.toLowerCase();
    return (
      TRAINING_PROGRAMS.find((p) =>
        titleLower.includes(p.title.toLowerCase())
      ) || null
    );
  }, [student]);

  const quickAmounts = useMemo(() => {
    if (!student || student.remainingBalanceNaira <= 0) return [];
    const options = [student.remainingBalanceNaira];
    if (student.remainingBalanceNaira >= 50000) options.push(25000);
    if (student.remainingBalanceNaira > 50000) options.push(50000);
    if (student.remainingBalanceNaira > 100000) options.push(100000);
    return Array.from(new Set(options)).sort((a, b) => b - a);
  }, [student]);

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPaymentError(null);
    setPaymentSuccess(null);
    await lookupStudent(phoneInput, identifierInput, false);
  }

  function handleSwitchStudent() {
    setStudent(null);
    setLookupError(null);
    setPaymentError(null);
    setPaymentSuccess(null);
    setAmountInput("");
    setNoteInput("");
    try {
      sessionStorage.removeItem(PORTAL_SESSION_KEY);
    } catch {
      // Ignore
    }
  }

  async function handlePaySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!student) return;

    setPaymentError(null);
    setPaymentSuccess(null);

    const amountToPay =
      payingMode === "registration"
        ? ADDITIONAL_FEES.registrationFee
        : numericAmount;

    if (amountToPay < 100) {
      setPaymentError("Please enter a valid payment amount (minimum ₦100).");
      return;
    }

    const publicKey = process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY;
    if (!publicKey) {
      setPaymentError("Paystack public key is not configured.");
      return;
    }

    setIsProcessing(true);

    try {
      const cleanEmail = emailInput.trim();
      const payerEmail = cleanEmail.includes("@")
        ? cleanEmail
        : `${student.studentId.toLowerCase()}@jhfacademy.com.ng`;

      const purposeLabel =
        payingMode === "registration"
          ? "registration"
          : `${student.programmeTitle} Tuition`;
      const description =
        payingMode === "registration"
          ? "Registration Fee (₦10,000)"
          : noteInput.trim()
          ? `${student.programmeTitle} Tuition (${noteInput.trim()})`
          : `${student.programmeTitle} Tuition Balance Payment`;

      const metadata = {
        studentId: student.studentId,
        fullName: student.fullName,
        phoneNumber: student.phoneNumber,
        emailAddress: cleanEmail,
        programme: student.programmeTitle,
        purpose: purposeLabel,
        note: noteInput.trim(),
        paymentType: "student-portal-balance",
      };

      const callbackUrl = `${window.location.origin}/portal?studentId=${encodeURIComponent(
        student.studentId
      )}`;

      const initRes = await fetch("/api/paystack/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: payerEmail,
          amountNaira: amountToPay,
          callbackUrl,
          metadata,
        }),
      });
      const initData = await initRes.json();
      if (!initRes.ok || !initData.status) {
        setPaymentError(
          initData.message || "Could not initialize Paystack checkout."
        );
        setIsProcessing(false);
        return;
      }

      const { reference, authorization_url, effectiveEmail } = initData.data;

      try {
        localStorage.setItem(
          PORTAL_PENDING_KEY,
          JSON.stringify({
            phoneNumber: student.phoneNumber,
            studentId: student.studentId,
            fullName: student.fullName,
            emailAddress: cleanEmail,
            purpose: payingMode,
            description,
            programmeTitle: student.programmeTitle,
          })
        );
      } catch {
        // Ignore
      }

      if (window.PaystackPop && paystackReady) {
        const handler = window.PaystackPop.setup({
          key: publicKey,
          email: effectiveEmail || payerEmail,
          amount: Math.round(amountToPay * 100),
          currency: "NGN",
          ref: reference,
          metadata,
          callback: (response: { reference: string }) => {
            void verifyAndConfirmReference(response.reference, {
              phoneNumber: student.phoneNumber,
              studentId: student.studentId,
              fullName: student.fullName,
              emailAddress: cleanEmail,
              purpose: payingMode,
              description,
              programmeTitle: student.programmeTitle,
            });
          },
          onClose: () => {
            setIsProcessing(false);
          },
        });
        handler.openIframe();
      } else {
        window.location.href = authorization_url;
      }
    } catch {
      setPaymentError("Network error connecting to Paystack.");
      setIsProcessing(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* ==================== VIEW 1: STUDENT SIGN-IN ==================== */}
      {!student && (
        <div className="mx-auto max-w-2xl rounded-3xl border border-purple-200 bg-white p-7 shadow-sm sm:p-10">
          <div className="text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-lavender text-brand-purple">
              <GraduationCap className="h-7 w-7" />
            </div>
            <h2 className="mt-4 font-serif text-3xl font-bold text-zinc-950">
              Sign In to Your Student Portal
            </h2>
            <p className="mt-2 text-sm text-zinc-600">
              Enter your registered phone number along with your Student ID (or
              surname) to see all fees paid, check your remaining balance, and
              pay online via Paystack.
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="mt-8 space-y-5">
            <div>
              <label
                htmlFor="portalPhone"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-zinc-700"
              >
                Registered Phone Number <span className="text-red-600">*</span>
              </label>
              <input
                id="portalPhone"
                type="tel"
                required
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="e.g. 08138143792"
                className="w-full rounded-xl border border-purple-200 px-4 py-3 text-sm text-zinc-900 outline-none focus:border-brand-purple focus:ring-2 focus:ring-brand-purple/20"
              />
            </div>

            <div>
              <label
                htmlFor="portalIdentifier"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-zinc-700"
              >
                Student ID or Surname <span className="text-red-600">*</span>
              </label>
              <input
                id="portalIdentifier"
                type="text"
                required
                value={identifierInput}
                onChange={(e) => setIdentifierInput(e.target.value)}
                placeholder="e.g. JHF-2026-8603 or Olodo"
                className="w-full rounded-xl border border-purple-200 px-4 py-3 text-sm text-zinc-900 outline-none focus:border-brand-purple focus:ring-2 focus:ring-brand-purple/20"
              />
              <p className="mt-1 text-xs text-zinc-500">
                Your Student ID appears on your Registration Slip &amp; Paystack
                receipt (starts with <code className="font-mono">JHF-</code>).
              </p>
            </div>

            {lookupError && (
              <div
                role="alert"
                className="space-y-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-800 sm:text-sm"
              >
                <p className="font-semibold">{lookupError}</p>
                <a
                  href={buildWhatsAppUrl(
                    "Hello Julian House of Fashion Academy, please help me check my Student ID and fee balance."
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-bold text-emerald-700 hover:underline"
                >
                  <MessageCircle className="h-4 w-4" />
                  Chat with Admissions on WhatsApp →
                </a>
              </div>
            )}

            <button
              type="submit"
              disabled={loadingLookup}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-brand-purple px-6 py-4 text-sm font-bold text-white shadow-md transition hover:bg-brand-violet disabled:opacity-60"
            >
              <Search className="h-4 w-4 text-brand-gold" />
              {loadingLookup
                ? "Checking Live Records & Paystack..."
                : "View My Paid Fees & Balance"}
            </button>
          </form>

          <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-purple-100 pt-5 text-xs text-zinc-600">
            <span>New to Julian House of Fashion Academy?</span>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/register"
                className="font-bold text-brand-purple hover:underline"
              >
                Register Online (₦10k) →
              </Link>
              <Link
                href="/pay"
                className="font-semibold text-zinc-700 hover:text-brand-purple hover:underline"
              >
                Quick Fee Link
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* ==================== VIEW 2: UNLOCKED STUDENT PORTAL ==================== */}
      {student && (
        <div className="space-y-8">
          {/* Top Student Banner */}
          <div className="no-print flex flex-col justify-between gap-4 rounded-3xl border border-purple-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-brand-purple px-3 py-0.5 font-mono text-xs font-bold text-brand-gold">
                  {student.studentId}
                </span>
                <span
                  className={`rounded-full border px-3 py-0.5 text-xs font-bold ${
                    STATUS_BADGES[student.status]?.className ||
                    "border-zinc-200 bg-zinc-100 text-zinc-700"
                  }`}
                >
                  {STATUS_BADGES[student.status]?.label || student.status}
                </span>
                <span className="rounded-full bg-brand-lavender px-2.5 py-0.5 text-[11px] font-bold text-brand-purple">
                  {student.trainingMode === "hybrid"
                    ? "Hybrid Training"
                    : "Physical Studio"}
                </span>
              </div>
              <h2 className="mt-2 font-serif text-2xl font-bold text-zinc-950 sm:text-3xl">
                Welcome, {student.fullName}
              </h2>
              <p className="text-sm text-zinc-600">
                Enrolled Programme:{" "}
                <strong className="text-brand-purple">
                  {student.programmeTitle}
                </strong>{" "}
                • Registered {student.registrationDate}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void lookupStudent(student.phoneNumber, student.studentId, false)
                }
                disabled={loadingLookup}
                className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-4 py-2 text-xs font-bold text-zinc-700 transition hover:bg-brand-lavender"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingLookup ? "animate-spin" : ""}`}
                />
                Refresh
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-4 py-2 text-xs font-bold text-brand-purple transition hover:bg-brand-lavender"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Statement
              </button>
              <button
                type="button"
                onClick={handleSwitchStudent}
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-4 py-2 text-xs font-bold text-zinc-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                Switch Student
              </button>
            </div>
          </div>

          {paymentSuccess && (
            <div className="no-print flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <p className="font-semibold">{paymentSuccess}</p>
            </div>
          )}

          {paymentError && (
            <div
              role="alert"
              className="no-print rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800"
            >
              {paymentError}
            </div>
          )}

          {/* 4 Financial KPI Cards */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-purple-100 bg-white p-5 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Total Course Tuition
              </p>
              <p className="mt-1 font-serif text-2xl font-bold text-zinc-950 sm:text-3xl">
                {student.programmeFeeNaira > 0
                  ? formatNaira(student.programmeFeeNaira)
                  : "Custom"}
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                {student.programmeTitle}
              </p>
            </div>

            <div className="rounded-2xl border border-purple-100 bg-white p-5 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Registration Form Fee
              </p>
              <p
                className={`mt-1 font-serif text-2xl font-bold sm:text-3xl ${
                  student.regFeePaidNaira > 0
                    ? "text-emerald-700"
                    : "text-amber-700"
                }`}
              >
                {formatNaira(student.regFeePaidNaira)}
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                {student.regFeePaidNaira > 0
                  ? "Verified & Paid"
                  : "₦10,000 Pending"}
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Tuition Paid So Far
              </p>
              <p className="mt-1 font-serif text-2xl font-bold text-emerald-800 sm:text-3xl">
                {formatNaira(student.tuitionPaidNaira)}
              </p>
              <p className="mt-1 text-[11px] text-emerald-700">
                Synced with Paystack
              </p>
            </div>

            <div
              className={`rounded-2xl border p-5 shadow-sm ${
                student.remainingBalanceNaira > 0
                  ? "border-amber-200 bg-amber-50/80"
                  : "border-emerald-200 bg-emerald-50/70"
              }`}
            >
              <p
                className={`text-[11px] font-bold uppercase tracking-wider ${
                  student.remainingBalanceNaira > 0
                    ? "text-amber-800"
                    : "text-emerald-800"
                }`}
              >
                Remaining Balance
              </p>
              <p
                className={`mt-1 font-serif text-2xl font-bold sm:text-3xl ${
                  student.remainingBalanceNaira > 0
                    ? "text-amber-900"
                    : "text-emerald-800"
                }`}
              >
                {formatNaira(student.remainingBalanceNaira)}
              </p>
              <p
                className={`mt-1 text-[11px] ${
                  student.remainingBalanceNaira > 0
                    ? "text-amber-800"
                    : "text-emerald-700"
                }`}
              >
                {student.remainingBalanceNaira > 0
                  ? "Pay in full or installments"
                  : "Tuition 100% Cleared!"}
              </p>
            </div>
          </div>

          {/* Main Grid: Student Info + Pay Balance Card */}
          <div className="no-print grid gap-8 lg:grid-cols-12">
            <div className="space-y-6 rounded-3xl border border-purple-200 bg-white p-6 shadow-sm lg:col-span-7 sm:p-8">
              {/* Progress Bar */}
              {student.programmeFeeNaira > 0 && (
                <div className="rounded-2xl border border-purple-100 bg-brand-lavender/45 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                    <span className="text-brand-purple">
                      Tuition Progress: {formatNaira(student.tuitionPaidNaira)}{" "}
                      of {formatNaira(student.programmeFeeNaira)} ({progressPct}
                      %)
                    </span>
                    <span className="text-zinc-700">
                      Balance: {formatNaira(student.remainingBalanceNaira)}
                    </span>
                  </div>
                  <div className="mt-2.5 h-3.5 w-full overflow-hidden rounded-full bg-purple-200">
                    <div
                      className="h-full rounded-full bg-brand-purple transition-all"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Profile & Guardian Summary */}
              <div className="grid gap-4 rounded-2xl border border-purple-100 bg-purple-50/30 p-5 text-sm sm:grid-cols-2">
                <div className="space-y-1.5">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-purple">
                    <User className="h-3.5 w-3.5" />
                    Student Information
                  </p>
                  <p>
                    <span className="text-zinc-500">Name:</span>{" "}
                    <strong className="text-zinc-900">{student.fullName}</strong>
                  </p>
                  <p>
                    <span className="text-zinc-500">Phone:</span>{" "}
                    <strong className="text-zinc-900">
                      {student.phoneNumber}
                    </strong>
                  </p>
                  {student.emailAddress && (
                    <p>
                      <span className="text-zinc-500">Email:</span>{" "}
                      <strong className="text-zinc-900">
                        {student.emailAddress}
                      </strong>
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-purple">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Guardian &amp; Study Details
                  </p>
                  <p>
                    <span className="text-zinc-500">Guardian:</span>{" "}
                    <strong className="text-zinc-900">
                      {student.guardianName || "On file"}
                    </strong>
                  </p>
                  <p>
                    <span className="text-zinc-500">Emergency Phone:</span>{" "}
                    <strong className="text-zinc-900">
                      {student.guardianPhone || "On file"}
                    </strong>
                  </p>
                  <p>
                    <span className="text-zinc-500">Accommodation:</span>{" "}
                    <strong className="text-zinc-900">
                      {student.wantsAccommodation
                        ? "Requested (₦50,000 / 3 mos separate)"
                        : "Not Requested"}
                    </strong>
                  </p>
                </div>
              </div>

              {/* Payment Options Help */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-purple-100 bg-brand-cream/40 p-4 text-xs text-zinc-700">
                <div>
                  <p className="font-bold text-zinc-900">
                    Need help or want to confirm a cash/bank transfer receipt?
                  </p>
                  <p className="mt-0.5 text-zinc-600">
                    Call {SITE_CONFIG.phoneDisplay} or message our Studio Admin
                    directly on WhatsApp.
                  </p>
                </div>
                <a
                  href={buildWhatsAppUrl(
                    `Hello JHF Academy, my name is ${student.fullName} (${student.studentId}). I would like to enquire about my tuition balance.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  WhatsApp Admin
                </a>
              </div>
            </div>

            {/* Right Column: Pay Balance Now Card */}
            <div className="lg:col-span-5">
              <form
                onSubmit={handlePaySubmit}
                className="sticky top-28 rounded-3xl bg-brand-purple p-6 text-white shadow-xl sm:p-8"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-gold px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-zinc-950">
                    <Wallet className="h-3.5 w-3.5" />
                    Pay Balance Online
                  </span>
                </div>

                <h3 className="mt-4 font-serif text-2xl font-bold">
                  {student.programmeTitle}
                </h3>
                <p className="text-xs text-purple-200">
                  {student.fullName} ({student.studentId})
                </p>

                {student.regFeePaidNaira <= 0 && (
                  <div className="mt-4 flex gap-2 rounded-xl bg-white/10 p-1 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        setPayingMode("registration");
                        setAmountInput(String(ADDITIONAL_FEES.registrationFee));
                      }}
                      className={`flex-1 rounded-lg px-3 py-2 transition ${
                        payingMode === "registration"
                          ? "bg-brand-gold text-zinc-950"
                          : "text-purple-100 hover:bg-white/10"
                      }`}
                    >
                      Reg Fee (₦10k)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPayingMode("tuition");
                        setAmountInput(
                          student.remainingBalanceNaira > 0
                            ? String(student.remainingBalanceNaira)
                            : ""
                        );
                      }}
                      className={`flex-1 rounded-lg px-3 py-2 transition ${
                        payingMode === "tuition"
                          ? "bg-brand-gold text-zinc-950"
                          : "text-purple-100 hover:bg-white/10"
                      }`}
                    >
                      Tuition Fee
                    </button>
                  </div>
                )}

                {payingMode === "tuition" && (
                  <div className="mt-5 space-y-4">
                    {quickAmounts.length > 0 && (
                      <div>
                        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-purple-200">
                          Quick Select Amount
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {quickAmounts.map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setAmountInput(String(amt))}
                              className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                                numericAmount === amt
                                  ? "border-brand-gold bg-brand-gold text-zinc-950"
                                  : "border-white/25 bg-white/10 text-white hover:bg-white/20"
                              }`}
                            >
                              {amt === student.remainingBalanceNaira
                                ? `Full Balance (${formatNaira(amt)})`
                                : formatNaira(amt)}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="portalAmount"
                        className="mb-1 block text-xs font-bold text-purple-100"
                      >
                        Amount You Want to Pay Now (₦)
                      </label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-serif text-xl font-bold text-brand-purple">
                          ₦
                        </span>
                        <input
                          id="portalAmount"
                          type="number"
                          min={100}
                          step="any"
                          value={amountInput}
                          onChange={(e) => setAmountInput(e.target.value)}
                          placeholder="e.g. 50000"
                          className="w-full rounded-xl bg-white py-3 pl-9 pr-4 font-serif text-2xl font-bold text-zinc-950 outline-none focus:ring-2 focus:ring-brand-gold"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="portalEmail"
                        className="mb-1 block text-xs font-medium text-purple-200"
                      >
                        Email for Receipt (Optional)
                      </label>
                      <input
                        id="portalEmail"
                        type="email"
                        value={emailInput}
                        onChange={(e) => setEmailInput(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-sm text-white placeholder-purple-300 outline-none focus:border-brand-gold"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="portalNote"
                        className="mb-1 block text-xs font-medium text-purple-200"
                      >
                        Payment Note (Optional)
                      </label>
                      <input
                        id="portalNote"
                        type="text"
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder="e.g. Final balance payment"
                        className="w-full rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-sm text-white placeholder-purple-300 outline-none focus:border-brand-gold"
                      />
                    </div>
                  </div>
                )}

                <div className="mt-5 flex items-baseline justify-between border-t border-white/20 pt-4">
                  <span className="text-sm font-medium text-purple-100">
                    Payable Now
                  </span>
                  <span className="font-serif text-4xl font-bold text-brand-gold">
                    {payingMode === "registration"
                      ? formatNaira(ADDITIONAL_FEES.registrationFee)
                      : formatNaira(numericAmount)}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={
                    isProcessing ||
                    (payingMode === "tuition" && numericAmount < 100)
                  }
                  className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-gold px-5 py-4 text-sm font-bold text-zinc-950 shadow-lg transition hover:bg-amber-300 disabled:opacity-50"
                >
                  <CreditCard className="h-4 w-4" />
                  {isProcessing
                    ? "Connecting to Paystack..."
                    : `Pay ${
                        payingMode === "registration"
                          ? formatNaira(ADDITIONAL_FEES.registrationFee)
                          : formatNaira(numericAmount)
                      } via Paystack`}
                </button>

                <p className="mt-3 text-center text-[11px] text-purple-200">
                  Your payment immediately updates your Paid Fees &amp; Balance
                  once completed.
                </p>
              </form>
            </div>
          </div>

          {/* Printable Verified Statement & Receipts */}
          <section className="print-card rounded-3xl border-2 border-purple-200 bg-white p-7 shadow-sm sm:p-9">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-purple-100 pb-5">
              <div>
                <BrandLogo showTagline />
                <h3 className="mt-3 font-serif text-2xl font-bold text-zinc-950">
                  Official Student Fee Statement — {student.fullName}
                </h3>
                <p className="text-xs text-zinc-600">
                  Student ID: <strong>{student.studentId}</strong> •{" "}
                  {student.programmeTitle} • Course Total:{" "}
                  <strong>{formatNaira(student.programmeFeeNaira)}</strong> •
                  Tuition Paid:{" "}
                  <strong className="text-emerald-700">
                    {formatNaira(student.tuitionPaidNaira)}
                  </strong>{" "}
                  • Remaining Balance:{" "}
                  <strong className="text-brand-purple">
                    {formatNaira(student.remainingBalanceNaira)}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="no-print inline-flex items-center gap-2 rounded-xl bg-brand-purple px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-violet"
              >
                <Printer className="h-4 w-4 text-brand-gold" />
                Print Receipts &amp; Statement
              </button>
            </div>

            {student.payments.length === 0 ? (
              <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
                No completed Paystack payments have been recorded on this account
                yet. Use the <strong>Pay Balance Online</strong> panel above to
                complete your payment.
              </div>
            ) : (
              <div className="mt-5 overflow-x-auto rounded-2xl border border-purple-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-brand-lavender text-xs font-bold uppercase text-brand-purple">
                    <tr>
                      <th className="px-4 py-3">Paystack Ref</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Description</th>
                      <th className="px-4 py-3">Channel</th>
                      <th className="px-4 py-3">Date Paid</th>
                      <th className="px-4 py-3 text-right">Amount Paid</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-purple-100">
                    {student.payments.map((pay) => (
                      <tr key={pay.reference}>
                        <td className="px-4 py-3 font-mono text-xs font-bold text-zinc-900">
                          {pay.reference}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-brand-purple">
                            {pay.purpose}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-zinc-700">
                          {pay.description}
                        </td>
                        <td className="px-4 py-3 uppercase text-xs text-zinc-600">
                          {pay.channel}
                        </td>
                        <td className="px-4 py-3 text-xs text-zinc-600">
                          {formatDate(pay.paidAt)}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-emerald-700">
                          {formatNaira(pay.amountNaira)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Official Course Outline for Enrolled Programme */}
          <section className="print-card print-page-break rounded-3xl border-2 border-purple-200 bg-white p-7 shadow-sm sm:p-9">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-100 pb-4">
              <div className="flex items-center gap-2.5 text-brand-purple">
                <BookOpen className="h-6 w-6" />
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    Official Training Curriculum
                  </p>
                  <h3 className="font-serif text-2xl font-bold text-zinc-950">
                    Course Outline —{" "}
                    {matchedProgram
                      ? matchedProgram.title
                      : student.programmeTitle}
                  </h3>
                </div>
              </div>
              {matchedProgram && (
                <span className="rounded-full bg-brand-lavender px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-brand-purple">
                  {matchedProgram.level} • {matchedProgram.duration}
                </span>
              )}
            </div>

            {matchedProgram ? (
              <>
                <p className="mt-4 text-sm leading-relaxed text-zinc-700">
                  {matchedProgram.summary}
                </p>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  {matchedProgram.courseOutline.map((mod, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-purple-100 bg-purple-50/25 p-5 break-inside-avoid"
                    >
                      <p className="text-xs font-bold uppercase tracking-wider text-brand-purple">
                        {mod.title}
                      </p>
                      <ul className="mt-3 space-y-2 text-xs leading-relaxed text-zinc-800 sm:text-sm">
                        {mod.topics.map((topic, tIdx) => (
                          <li key={tIdx} className="flex items-start gap-2">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-goldDark" />
                            <span>{topic}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5 break-inside-avoid">
                    <p className="text-xs font-bold uppercase tracking-wider text-brand-goldDark">
                      Expected Outcome
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-zinc-800 sm:text-sm">
                      {matchedProgram.expectedOutcomeText}
                    </p>
                    {matchedProgram.finalProject && (
                      <div className="mt-3 border-t border-amber-200 pt-3">
                        <p className="text-xs font-bold uppercase tracking-wider text-brand-purple">
                          Final Project
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-zinc-800 sm:text-sm">
                          {matchedProgram.finalProject}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-purple-100 bg-brand-lavender/30 p-5 break-inside-avoid">
                    <p className="text-xs font-bold uppercase tracking-wider text-brand-purple">
                      Training Venue, Class Hours &amp; Key Attendance Rules
                    </p>
                    <p className="mt-2 text-xs font-semibold text-zinc-900 sm:text-sm">
                      {SITE_CONFIG.address.full}
                    </p>
                    <p className="mt-1 text-xs text-zinc-600">
                      Mon – Fri: 9:00 AM – 5:00 PM • Weekends: Closed (Visits by
                      Appointment)
                    </p>
                    <ul className="mt-3 space-y-1.5 text-xs text-zinc-700 sm:text-sm">
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-purple" />
                        <span>
                          Tuition and registration fees are non-refundable once
                          training commences.
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-purple" />
                        <span>
                          Maximum 25% of training days permitted for valid
                          excused absence.
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-purple" />
                        <span>
                          Student Support: {SITE_CONFIG.phoneDisplay}
                        </span>
                      </li>
                    </ul>
                  </div>
                </div>
              </>
            ) : (
              <div className="mt-5 rounded-2xl border border-purple-100 bg-purple-50/40 p-5 text-sm text-zinc-700">
                Custom programme outline enrolled ({student.programmeTitle}).
                Visit our{" "}
                <Link
                  href="/academy"
                  className="font-bold text-brand-purple hover:underline"
                >
                  Academy &amp; Fees page
                </Link>{" "}
                or chat with Admissions for your personalised syllabus schedule.
              </div>
            )}
          </section>

          {/* School Rules, Regulations & Signed Code of Conduct */}
          <section className="print-card rounded-3xl border-2 border-purple-200 bg-white p-7 shadow-sm sm:p-9">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-purple-100 pb-4">
              <div className="flex items-center gap-2.5 text-brand-purple">
                <ScrollText className="h-6 w-6" />
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    Student Code of Conduct
                  </p>
                  <h3 className="font-serif text-2xl font-bold text-zinc-950">
                    School Rules &amp; Regulations
                  </h3>
                </div>
              </div>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                Agreed at Registration
              </span>
            </div>

            <p className="mt-4 text-sm text-zinc-700">
              At Julian House of Fashion, we are committed to maintaining a
              conducive, respectful and disciplined learning environment. All
              students abide by the following rules throughout their training:
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {SCHOOL_RULES.map((rule) => (
                <div
                  key={rule.title}
                  className="rounded-2xl border border-purple-100 bg-brand-lavender/35 p-5 break-inside-avoid"
                >
                  <h4 className="text-sm font-bold text-brand-purple">
                    {rule.title}
                  </h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-zinc-700 sm:text-sm">
                    {rule.body}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-6 rounded-2xl border border-purple-200 bg-purple-50/40 p-5 text-xs text-zinc-700 sm:text-sm">
              <p className="font-bold uppercase tracking-wider text-brand-purple">
                Signed Registration Agreement &amp; Acknowledgements
              </p>
              <ul className="mt-2.5 space-y-1.5">
                <li>
                  [✓] Agreed to abide by Julian House of Fashion Rules &amp;
                  Regulations (Student Pictures, Care of Property, Phone Usage,
                  Discipline, Cleanliness, Payment &amp; Refund Policy).
                </li>
                <li>
                  [✓] Acknowledged Photography &amp; Publicity policy for
                  school activities.
                </li>
                <li>
                  [✓] Agreed to the No-Refund Policy after commencement of
                  training.
                </li>
              </ul>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-purple-200 pt-3">
                <p>
                  <strong>Electronic Signature:</strong>{" "}
                  <span className="font-serif text-base italic text-zinc-950">
                    {student.electronicSignature || student.fullName}
                  </span>
                </p>
                <p>
                  <strong>Date Registered:</strong> {student.registrationDate}
                </p>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export function StudentPortalClient() {
  return (
    <Suspense
      fallback={
        <div className="rounded-3xl border border-purple-200 bg-white p-10 text-center text-sm text-zinc-500">
          Loading Julian House of Fashion Student Portal...
        </div>
      }
    >
      <StudentPortalInner />
    </Suspense>
  );
}
