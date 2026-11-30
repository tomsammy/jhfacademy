"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  Home,
  MessageCircle,
  Phone,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Star,
  User,
} from "lucide-react";
import type {
  StudentRegistration,
  StudentRegistrationStatus,
} from "@/lib/db";

const STUDENT_STATUS_META: Record<
  StudentRegistrationStatus,
  { label: string; badgeClass: string }
> = {
  pending_payment: {
    label: "Pending ₦10k Fee",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
  },
  registered: {
    label: "Registered (Paid ₦10k)",
    badgeClass: "bg-blue-100 text-blue-800 border-blue-200",
  },
  tuition_started: {
    label: "Tuition Started",
    badgeClass: "bg-purple-100 text-brand-purple border-purple-200",
  },
  fully_paid: {
    label: "Fully Paid",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  graduated: {
    label: "Graduated",
    badgeClass: "bg-teal-100 text-teal-800 border-teal-200",
  },
  archived: {
    label: "Archived",
    badgeClass: "bg-zinc-100 text-zinc-600 border-zinc-200",
  },
};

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

function toStudentWhatsAppHref(
  phone: string,
  fullName: string,
  programmeTitle: string,
  studentId: string,
  status: StudentRegistrationStatus
): string {
  const digits = phone.replace(/\D/g, "");
  const normalized = digits.startsWith("0")
    ? `234${digits.slice(1)}`
    : digits.startsWith("234")
    ? digits
    : `234${digits}`;
  const msg =
    status === "pending_payment"
      ? encodeURIComponent(
          `Hello ${fullName}! We noticed you started your registration for ${programmeTitle} at Julian House of Fashion Academy (${studentId}) and haven't completed the ₦10,000 registration payment yet. Let us know if you need any assistance completing enrollment!`
        )
      : encodeURIComponent(
          `Hello ${fullName}! This is Julian House of Fashion Academy regarding your enrollment (${studentId} — ${programmeTitle}).`
        );
  return `https://wa.me/${normalized}?text=${msg}`;
}

function escapeCsvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

interface AdminRegistrationsPanelProps {
  registrations: StudentRegistration[];
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onUpdated: (updated: StudentRegistration) => void;
  onError: (msg: string) => void;
}

export function AdminRegistrationsPanel({
  registrations,
  loading,
  error,
  onRefresh,
  onUpdated,
  onError,
}: AdminRegistrationsPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<
    | "all"
    | "pending_payment"
    | "registered_group"
    | "hybrid"
    | "accommodation"
    | "starred"
  >("all");
  const [selectedId, setSelectedId] = useState<number | null>(
    registrations.length > 0 ? registrations[0].id : null
  );
  const [notesDraft, setNotesDraft] = useState("");
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [syncingPaystack, setSyncingPaystack] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  useEffect(() => {
    setSelectedId((prev) => {
      if (prev && registrations.some((item) => item.id === prev)) return prev;
      return registrations.length > 0 ? registrations[0].id : null;
    });
  }, [registrations]);

  const selectedStudent = useMemo(
    () => registrations.find((item) => item.id === selectedId) || null,
    [registrations, selectedId]
  );

  useEffect(() => {
    if (selectedStudent) {
      setNotesDraft(selectedStudent.adminNotes || "");
      setSaveToast(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedStudent?.id]);

  const patchStudent = async (
    id: number,
    patch: {
      status?: StudentRegistrationStatus;
      isStarred?: boolean;
      adminNotes?: string;
    },
    successText: string
  ) => {
    setSavingUpdate(true);
    setSaveToast(null);
    try {
      const res = await fetch("/api/admin/registrations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, ...patch }),
      });
      const data = await res.json();
      if (!res.ok) {
        onError(data?.error || "Could not update student record.");
        return;
      }
      onUpdated(data.registration as StudentRegistration);
      setSaveToast(successText);
    } catch {
      onError("Network error saving student record.");
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleSyncPaystack = async () => {
    setSyncingPaystack(true);
    setSaveToast(null);
    try {
      const res = await fetch("/api/admin/registrations", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        onError(data?.error || "Could not sync from Paystack.");
        return;
      }
      await onRefresh();
      const syncedCount = Number(data?.sync?.studentsSynced || 0);
      setSaveToast(
        `Synced ${syncedCount} student record(s) from Paystack.`
      );
    } catch {
      onError("Network error syncing from Paystack.");
    } finally {
      setSyncingPaystack(false);
    }
  };

  const filteredRegistrations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return registrations.filter((item) => {
      if (filterMode === "pending_payment" && item.status !== "pending_payment")
        return false;
      if (
        filterMode === "registered_group" &&
        !["registered", "tuition_started", "fully_paid", "graduated"].includes(
          item.status
        )
      )
        return false;
      if (filterMode === "hybrid" && item.trainingMode !== "hybrid")
        return false;
      if (filterMode === "accommodation" && !item.wantsAccommodation)
        return false;
      if (filterMode === "starred" && !item.isStarred) return false;
      if (!q) return true;
      const haystack = [
        item.studentId,
        item.fullName,
        item.phoneNumber,
        item.emailAddress,
        item.guardianName,
        item.guardianPhone,
        item.programmeTitle,
        item.paystackReference,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [registrations, searchQuery, filterMode]);

  const counts = useMemo(() => {
    const unpaid = registrations.filter(
      (r) => r.status === "pending_payment"
    ).length;
    const admitted = registrations.filter((r) =>
      ["registered", "tuition_started", "fully_paid", "graduated"].includes(
        r.status
      )
    ).length;
    const hybridCount = registrations.filter(
      (r) => r.trainingMode === "hybrid"
    ).length;
    const accCount = registrations.filter((r) => r.wantsAccommodation).length;
    const totalCollected = registrations.reduce(
      (sum, r) =>
        sum + Number(r.regFeePaidNaira || 0) + Number(r.tuitionPaidNaira || 0),
      0
    );
    return {
      unpaid,
      admitted,
      hybridCount,
      accCount,
      totalCollected,
    };
  }, [registrations]);

  const exportCsv = () => {
    const headers = [
      "Student ID",
      "Created At",
      "Status",
      "Full Name",
      "Phone",
      "Email",
      "Guardian Name",
      "Guardian Phone",
      "Training Mode",
      "Programme",
      "Course Fee (NGN)",
      "Reg Fee Paid (NGN)",
      "Tuition Paid (NGN)",
      "Accommodation",
      "How Heard",
      "Signature",
      "Reg Date",
      "Paystack Ref",
      "Admin Notes",
    ];
    const rows = filteredRegistrations.map((s) =>
      [
        s.studentId,
        s.createdAt,
        s.status,
        s.fullName,
        s.phoneNumber,
        s.emailAddress,
        s.guardianName,
        s.guardianPhone,
        s.trainingMode,
        s.programmeTitle,
        String(s.programmeFeeNaira),
        String(s.regFeePaidNaira),
        String(s.tuitionPaidNaira),
        s.wantsAccommodation ? "Yes (₦50k)" : "No",
        s.heardAbout,
        s.electronicSignature,
        s.registrationDate,
        s.paystackReference,
        s.adminNotes,
      ]
        .map((c) => escapeCsvCell(String(c || "")))
        .join(",")
    );
    const csv = [headers.map(escapeCsvCell).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `jhf-academy-registrations-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-purple-100 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div>
          <h2 className="font-serif text-xl font-bold text-zinc-950 sm:text-2xl">
            Academy Course Registrations — Prospects &amp; Admitted Students
          </h2>
          <p className="text-xs text-zinc-500">
            Foundation, Intermediate, Advanced, 9-Month Full Programme, Male
            Fashion Design &amp; Hybrid enrolments from{" "}
            <span className="font-mono font-semibold text-brand-purple">
              /register
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/register"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-3.5 py-2 text-xs font-bold text-brand-purple transition hover:bg-brand-lavender"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Registration Portal
          </Link>
          <button
            type="button"
            onClick={handleSyncPaystack}
            disabled={syncingPaystack || loading}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50"
          >
            <CreditCard
              className={`h-3.5 w-3.5 ${syncingPaystack ? "animate-pulse" : ""}`}
            />
            {syncingPaystack ? "Syncing..." : "Sync Paystack"}
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-3.5 py-2 text-xs font-bold text-zinc-700 transition hover:bg-brand-lavender"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={filteredRegistrations.length === 0}
            className="inline-flex items-center gap-1.5 rounded-full bg-brand-purple px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-violet disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-brand-gold" />
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-blue-800">
            Admitted (Paid ₦10k)
          </p>
          <p className="mt-1 font-serif text-3xl font-bold text-blue-700">
            {counts.admitted}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
            Prospects (Unpaid)
          </p>
          <p className="mt-1 font-serif text-3xl font-bold text-amber-700">
            {counts.unpaid}
          </p>
        </div>
        <div className="rounded-2xl border border-purple-200 bg-brand-lavender/50 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-purple">
            Hybrid Mode
          </p>
          <p className="mt-1 font-serif text-3xl font-bold text-brand-purple">
            {counts.hybridCount}
          </p>
        </div>
        <div className="rounded-2xl border border-cyan-200 bg-cyan-50/70 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-800">
            Accommodation Req.
          </p>
          <p className="mt-1 font-serif text-3xl font-bold text-cyan-700">
            {counts.accCount}
          </p>
        </div>
        <div className="col-span-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm sm:col-span-1">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
            Fees Logged (DB)
          </p>
          <p className="mt-1 font-serif text-2xl font-bold text-emerald-700 sm:text-3xl">
            ₦{counts.totalCollected.toLocaleString("en-NG")}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-purple-100 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by student name, ID, phone, guardian, programme, or email..."
            className="w-full rounded-xl border border-zinc-200 py-2.5 pl-10 pr-4 text-sm text-zinc-900 focus:border-brand-purple focus:outline-none focus:ring-2 focus:ring-purple-100"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all", label: "All" },
              { id: "pending_payment", label: "Prospects (Unpaid)" },
              { id: "registered_group", label: "Admitted / Paid" },
              { id: "hybrid", label: "Hybrid" },
              { id: "accommodation", label: "Accommodation" },
              { id: "starred", label: "★ Starred" },
            ] as const
          ).map((tab) => {
            const active = filterMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? "bg-brand-purple text-white"
                    : "border border-zinc-200 bg-white text-zinc-600 hover:border-purple-200 hover:text-brand-purple"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Master-Detail View */}
      {filteredRegistrations.length === 0 ? (
        <div className="rounded-3xl border border-purple-100 bg-white p-12 text-center shadow-sm">
          <p className="font-serif text-2xl font-bold text-zinc-900">
            {registrations.length === 0
              ? "No New Student Registrations Logged Yet"
              : "No Matching Students Found"}
          </p>
          <p className="mt-2 text-sm text-zinc-600">
            {registrations.length === 0
              ? "Every applicant who submits the /register form appears here automatically (including prospects who haven't completed the ₦10k payment). Check the All Paystack Payments tab for past historical Paystack transactions."
              : "Try clearing your search input or changing the filter."}
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div
            className={`space-y-2.5 lg:col-span-5 ${
              selectedStudent ? "hidden lg:block" : "block"
            }`}
          >
            {filteredRegistrations.map((item) => {
              const isSelected = item.id === selectedId;
              const statusInfo =
                STUDENT_STATUS_META[item.status] ||
                STUDENT_STATUS_META.pending_payment;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full rounded-2xl border p-4 text-left transition ${
                    isSelected
                      ? "border-brand-purple bg-brand-lavender/50 shadow-md ring-2 ring-purple-200"
                      : "border-purple-100 bg-white hover:border-purple-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-serif text-lg font-bold text-zinc-950">
                        {item.fullName}
                      </p>
                      <p className="mt-0.5 truncate text-xs font-semibold text-brand-purple">
                        {item.programmeTitle}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.isStarred && (
                        <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                      )}
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${statusInfo.badgeClass}`}
                      >
                        {statusInfo.label}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between border-t border-purple-50 pt-2 text-[11px] text-zinc-500">
                    <span>
                      {item.phoneNumber}
                      {item.wantsAccommodation ? " • Hostels" : ""}
                    </span>
                    <span className="font-mono font-semibold text-brand-purple">
                      {item.studentId}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            {selectedStudent ? (
              <div className="rounded-3xl border border-purple-200 bg-white p-6 shadow-md sm:p-8">
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="mb-4 inline-flex items-center gap-1.5 text-xs font-bold text-brand-purple lg:hidden"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back to All Students
                </button>

                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-purple-100 pb-5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-brand-purple px-3 py-0.5 font-mono text-xs font-bold text-brand-gold">
                        {selectedStudent.studentId}
                      </span>
                      <span className="rounded-full bg-purple-50 px-3 py-0.5 text-xs font-bold uppercase text-brand-purple">
                        {selectedStudent.trainingMode === "hybrid"
                          ? "Hybrid Mode"
                          : "Physical Studio"}
                      </span>
                      {selectedStudent.wantsAccommodation && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-cyan-50 px-2.5 py-0.5 text-xs font-bold text-cyan-800">
                          <Home className="h-3 w-3" />
                          Accommodation
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
                        <Calendar className="h-3.5 w-3.5" />
                        {formatDate(selectedStudent.createdAt)}
                      </span>
                    </div>
                    <h3 className="mt-2 font-serif text-3xl font-bold text-zinc-950">
                      {selectedStudent.fullName}
                    </h3>
                    <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-brand-purple">
                      <BookOpen className="h-4 w-4" />
                      {selectedStudent.programmeTitle}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={savingUpdate}
                    onClick={() =>
                      patchStudent(
                        selectedStudent.id,
                        { isStarred: !selectedStudent.isStarred },
                        selectedStudent.isStarred
                          ? "Removed from Starred"
                          : "Marked as Starred"
                      )
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-bold transition ${
                      selectedStudent.isStarred
                        ? "border-amber-300 bg-amber-50 text-amber-800"
                        : "border-zinc-200 bg-white text-zinc-700 hover:border-amber-300"
                    }`}
                  >
                    <Star
                      className={`h-4 w-4 ${
                        selectedStudent.isStarred
                          ? "fill-amber-400 text-amber-500"
                          : "text-zinc-400"
                      }`}
                    />
                    {selectedStudent.isStarred ? "Starred" : "Star Student"}
                  </button>
                </div>

                {/* Contact & Guardian Grid */}
                <div className="mt-5 grid gap-4 rounded-2xl border border-purple-100 bg-brand-lavender/35 p-5 sm:grid-cols-2">
                  <div className="space-y-1.5 text-sm">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-purple">
                      <User className="h-3.5 w-3.5" />
                      Student Details
                    </p>
                    <p>
                      <span className="text-zinc-500">Phone:</span>{" "}
                      <strong className="text-zinc-900">
                        {selectedStudent.phoneNumber}
                      </strong>
                    </p>
                    {selectedStudent.emailAddress && (
                      <p>
                        <span className="text-zinc-500">Email:</span>{" "}
                        <strong className="text-zinc-900">
                          {selectedStudent.emailAddress}
                        </strong>
                      </p>
                    )}
                    <p>
                      <span className="text-zinc-500">Referral:</span>{" "}
                      <strong className="text-zinc-900">
                        {selectedStudent.heardAbout || "Not specified"}
                      </strong>
                    </p>
                    <p>
                      <span className="text-zinc-500">Signed:</span>{" "}
                      <strong className="italic text-zinc-900">
                        {selectedStudent.electronicSignature || "—"}
                      </strong>{" "}
                      ({selectedStudent.registrationDate})
                    </p>

                    <div className="flex flex-wrap gap-2 pt-2">
                      <a
                        href={`tel:${selectedStudent.phoneNumber}`}
                        className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-white px-3 py-1 text-xs font-bold text-brand-purple hover:bg-brand-lavender"
                      >
                        <Phone className="h-3 w-3" />
                        Call Student
                      </a>
                      <a
                        href={toStudentWhatsAppHref(
                          selectedStudent.phoneNumber,
                          selectedStudent.fullName,
                          selectedStudent.programmeTitle,
                          selectedStudent.studentId,
                          selectedStudent.status
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-3 w-3" />
                        {selectedStudent.status === "pending_payment"
                          ? "Follow Up Prospect (WhatsApp)"
                          : "Message Student (WhatsApp)"}
                      </a>
                    </div>
                  </div>

                  {/* Guardian & Financial Ledger */}
                  <div className="space-y-1.5 text-sm">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-purple">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Parent / Guardian &amp; Fees
                    </p>
                    <p>
                      <span className="text-zinc-500">Guardian:</span>{" "}
                      <strong className="text-zinc-900">
                        {selectedStudent.guardianName}
                      </strong>
                    </p>
                    <p>
                      <span className="text-zinc-500">Emergency Phone:</span>{" "}
                      <a
                        href={`tel:${selectedStudent.guardianPhone}`}
                        className="font-bold text-brand-purple hover:underline"
                      >
                        {selectedStudent.guardianPhone}
                      </a>
                    </p>
                    <div className="mt-2 rounded-xl border border-purple-200 bg-white p-3 text-xs">
                      <p className="flex justify-between">
                        <span className="text-zinc-500">Reg Fee Paid:</span>
                        <strong
                          className={
                            selectedStudent.regFeePaidNaira > 0
                              ? "text-emerald-700"
                              : "text-amber-700"
                          }
                        >
                          ₦
                          {selectedStudent.regFeePaidNaira.toLocaleString(
                            "en-NG"
                          )}
                        </strong>
                      </p>
                      <p className="mt-1 flex justify-between">
                        <span className="text-zinc-500">Tuition Paid:</span>
                        <strong className="text-brand-purple">
                          ₦
                          {selectedStudent.tuitionPaidNaira.toLocaleString(
                            "en-NG"
                          )}
                        </strong>
                      </p>
                      {selectedStudent.programmeFeeNaira > 0 && (
                        <>
                          <p className="mt-1 flex justify-between border-t border-purple-50 pt-1">
                            <span className="text-zinc-500">
                              Course Tuition Total:
                            </span>
                            <strong className="text-zinc-900">
                              ₦
                              {selectedStudent.programmeFeeNaira.toLocaleString(
                                "en-NG"
                              )}
                            </strong>
                          </p>
                          <p className="mt-1 flex justify-between">
                            <span className="text-zinc-500">
                              Tuition Balance:
                            </span>
                            <strong
                              className={
                                selectedStudent.programmeFeeNaira -
                                  selectedStudent.tuitionPaidNaira >
                                0
                                  ? "text-amber-700"
                                  : "text-emerald-700"
                              }
                            >
                              ₦
                              {Math.max(
                                0,
                                selectedStudent.programmeFeeNaira -
                                  selectedStudent.tuitionPaidNaira
                              ).toLocaleString("en-NG")}
                            </strong>
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Verified Payment History for Student */}
                {selectedStudent.payments.length > 0 && (
                  <div className="mt-5">
                    <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-500">
                      <CreditCard className="h-3.5 w-3.5" />
                      Recorded Paystack Payments ({selectedStudent.payments.length})
                    </p>
                    <div className="mt-2 space-y-2">
                      {selectedStudent.payments.map((pay) => (
                        <div
                          key={pay.reference}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-2.5 text-xs"
                        >
                          <div>
                            <p className="font-bold text-zinc-900">
                              {pay.description}
                            </p>
                            <p className="font-mono text-[11px] text-zinc-600">
                              {pay.reference} • {pay.channel.toUpperCase()} •{" "}
                              {formatDate(pay.paidAt)}
                            </p>
                          </div>
                          <span className="font-serif text-base font-bold text-emerald-700">
                            ₦{pay.amountNaira.toLocaleString("en-NG")}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Status & Admin Notes */}
                <div className="mt-6 space-y-4 border-t border-purple-100 pt-6">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-zinc-500">
                      Student Enrollment Status
                    </label>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(
                        Object.keys(
                          STUDENT_STATUS_META
                        ) as StudentRegistrationStatus[]
                      ).map((statusKey) => {
                        const meta = STUDENT_STATUS_META[statusKey];
                        const active = selectedStudent.status === statusKey;
                        return (
                          <button
                            key={statusKey}
                            type="button"
                            disabled={savingUpdate}
                            onClick={() =>
                              patchStudent(
                                selectedStudent.id,
                                { status: statusKey },
                                `Status updated to ${meta.label}`
                              )
                            }
                            className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                              active
                                ? "border-brand-purple bg-brand-purple text-white shadow-sm"
                                : "border-zinc-200 bg-white text-zinc-700 hover:border-purple-200"
                            }`}
                          >
                            {meta.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="studentAdminNotes"
                      className="block text-xs font-bold uppercase tracking-wider text-zinc-500"
                    >
                      Private Admin Notes
                    </label>
                    <textarea
                      id="studentAdminNotes"
                      rows={2}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="Write follow-up notes, cohort batch, hostel details, or offline payment notes..."
                      className="mt-1.5 w-full rounded-xl border border-zinc-300 px-4 py-2.5 text-sm text-zinc-900 focus:border-brand-purple focus:outline-none focus:ring-2 focus:ring-purple-200"
                    />
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={savingUpdate}
                        onClick={() =>
                          patchStudent(
                            selectedStudent.id,
                            { adminNotes: notesDraft },
                            "Admin notes saved"
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-full bg-brand-purple px-5 py-2 text-xs font-bold text-white transition hover:bg-brand-violet disabled:opacity-60"
                      >
                        <Save className="h-3.5 w-3.5 text-brand-gold" />
                        {savingUpdate ? "Saving..." : "Save Notes"}
                      </button>

                      {saveToast && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {saveToast}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="hidden rounded-3xl border border-purple-100 bg-white p-12 text-center lg:block">
                <p className="text-sm text-zinc-500">
                  Select a student on the left to view full details.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
