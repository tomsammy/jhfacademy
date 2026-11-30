"use client";

import React, { useMemo, useState } from "react";
import {
  CreditCard,
  Download,
  MessageCircle,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import type { PaystackTransactionItem } from "@/app/api/admin/paystack/route";

function formatDate(iso: string): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("en-NG", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function escapeCsvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function toWhatsAppUrl(phone: string, name: string, amountNaira: number): string {
  const digits = phone.replace(/\D/g, "");
  const normalized = digits.startsWith("0")
    ? `234${digits.slice(1)}`
    : digits.startsWith("234")
    ? digits
    : `234${digits}`;
  const msg = encodeURIComponent(
    `Hello ${name}! This is Julian House of Fashion regarding your ₦${amountNaira.toLocaleString(
      "en-NG"
    )} Paystack transaction.`
  );
  return `https://wa.me/${normalized}?text=${msg}`;
}

interface AdminPaystackPanelProps {
  mode: string;
  transactions: PaystackTransactionItem[];
  totals: {
    totalTransactions: number;
    totalVolumeNaira: number;
    pendingTransfersNaira: number;
  };
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
}

export function AdminPaystackPanel({
  mode,
  transactions,
  totals,
  loading,
  error,
  onRefresh,
}: AdminPaystackPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "success" | "abandoned" | "failed"
  >("all");
  const [selectedRef, setSelectedRef] = useState<string | null>(
    transactions.length > 0 ? transactions[0].reference : null
  );

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (statusFilter !== "all" && tx.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        tx.reference,
        tx.customerName,
        tx.customerEmail,
        tx.customerPhone,
        tx.channel,
        tx.gatewayResponse,
        JSON.stringify(tx.metadata),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [transactions, searchQuery, statusFilter]);

  const selectedTx = useMemo(() => {
    return (
      filteredTransactions.find((t) => t.reference === selectedRef) ||
      filteredTransactions[0] ||
      null
    );
  }, [filteredTransactions, selectedRef]);

  const summary = useMemo(() => {
    const successRows = transactions.filter((t) => t.status === "success");
    const abandonedRows = transactions.filter((t) => t.status === "abandoned");
    const failedRows = transactions.filter((t) => t.status === "failed");
    const loadedSuccessNaira = successRows.reduce(
      (sum, t) => sum + t.amountNaira,
      0
    );
    return {
      successCount: successRows.length,
      abandonedCount: abandonedRows.length,
      failedCount: failedRows.length,
      loadedSuccessNaira,
    };
  }, [transactions]);

  const exportCsv = () => {
    const headers = [
      "Reference",
      "Status",
      "Amount (NGN)",
      "Fees (NGN)",
      "Channel",
      "Customer Name",
      "Customer Email",
      "Customer Phone",
      "Paid At",
      "Created At",
      "Gateway Response",
      "Metadata",
    ];
    const rows = filteredTransactions.map((tx) =>
      [
        tx.reference,
        tx.status,
        String(tx.amountNaira),
        String(tx.feesNaira),
        tx.channel,
        tx.customerName,
        tx.customerEmail,
        tx.customerPhone,
        tx.paidAt,
        tx.createdAt,
        tx.gatewayResponse,
        JSON.stringify(tx.metadata),
      ]
        .map((c) => escapeCsvCell(String(c || "")))
        .join(",")
    );
    const csv = [headers.map(escapeCsvCell).join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `jhf-paystack-transactions-${new Date()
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
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif text-xl font-bold text-zinc-950 sm:text-2xl">
              Live Paystack Payments Ledger
            </h2>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                mode === "live"
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              <ShieldCheck className="h-3 w-3" />
              Paystack {mode === "live" ? "Live" : "Test"} API
            </span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-500">
            Synced directly from Paystack — includes all historical and new
            payments across registrations, tuition, Hangout 2027, and payment
            links.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-white px-4 py-2 text-xs font-bold text-brand-purple transition hover:bg-brand-lavender"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Sync from Paystack
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={filteredTransactions.length === 0}
            className="inline-flex items-center gap-1.5 rounded-full bg-brand-purple px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-violet disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-brand-gold" />
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
            Account Volume (Paystack)
          </p>
          <p className="mt-1 font-serif text-2xl font-bold text-emerald-700 sm:text-3xl">
            ₦
            {(
              totals.totalVolumeNaira || summary.loadedSuccessNaira
            ).toLocaleString("en-NG")}
          </p>
        </div>
        <div className="rounded-2xl border border-purple-200 bg-brand-lavender/50 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-purple">
            Successful Payments
          </p>
          <p className="mt-1 font-serif text-3xl font-bold text-brand-purple">
            {summary.successCount}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
            Abandoned / Unpaid
          </p>
          <p className="mt-1 font-serif text-3xl font-bold text-amber-700">
            {summary.abandonedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-red-200 bg-red-50/60 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-red-800">
            Failed Attempts
          </p>
          <p className="mt-1 font-serif text-3xl font-bold text-red-700">
            {summary.failedCount}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col gap-3 rounded-2xl border border-purple-100 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by customer name, email, phone, Paystack reference, or programme..."
            className="w-full rounded-xl border border-zinc-200 py-2.5 pl-10 pr-4 text-sm text-zinc-900 focus:border-brand-purple focus:outline-none focus:ring-2 focus:ring-purple-100"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all", label: `All (${transactions.length})` },
              { id: "success", label: `Successful (${summary.successCount})` },
              {
                id: "abandoned",
                label: `Abandoned (${summary.abandonedCount})`,
              },
              { id: "failed", label: `Failed (${summary.failedCount})` },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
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

      {/* Transactions Master-Detail */}
      {filteredTransactions.length === 0 ? (
        <div className="rounded-3xl border border-purple-100 bg-white p-12 text-center shadow-sm">
          <CreditCard className="mx-auto h-10 w-10 text-purple-300" />
          <p className="mt-3 font-serif text-2xl font-bold text-zinc-900">
            {loading
              ? "Loading Transactions from Paystack..."
              : "No Matching Paystack Transactions"}
          </p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="max-h-[650px] space-y-2.5 overflow-y-auto pr-1 lg:col-span-6">
            {filteredTransactions.map((tx) => {
              const isSelected = selectedTx?.reference === tx.reference;
              const isSuccess = tx.status === "success";
              const isAbandoned = tx.status === "abandoned";
              const programmeTag =
                typeof tx.metadata?.programme === "string"
                  ? tx.metadata.programme
                  : typeof tx.metadata?.purpose === "string"
                  ? tx.metadata.purpose
                  : typeof tx.metadata?.event === "string"
                  ? tx.metadata.event
                  : "";
              return (
                <button
                  key={`${tx.id}-${tx.reference}`}
                  type="button"
                  onClick={() => setSelectedRef(tx.reference)}
                  className={`w-full rounded-2xl border p-4 text-left transition ${
                    isSelected
                      ? "border-brand-purple bg-brand-lavender/50 shadow-md ring-2 ring-purple-200"
                      : "border-purple-100 bg-white hover:border-purple-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-serif text-lg font-bold text-zinc-950">
                        {tx.customerName}
                      </p>
                      <p className="truncate text-xs text-zinc-500">
                        {tx.customerEmail}
                        {tx.customerPhone ? ` • ${tx.customerPhone}` : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-serif text-lg font-bold text-zinc-950">
                        ₦{tx.amountNaira.toLocaleString("en-NG")}
                      </p>
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          isSuccess
                            ? "bg-emerald-100 text-emerald-800"
                            : isAbandoned
                            ? "bg-amber-100 text-amber-800"
                            : "bg-red-100 text-red-800"
                        }`}
                      >
                        {tx.status}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-purple-50 pt-2 text-[11px] text-zinc-500">
                    <span className="truncate font-medium text-brand-purple">
                      {programmeTag || tx.channel.toUpperCase()}
                    </span>
                    <span className="shrink-0">
                      {formatDate(tx.paidAt || tx.createdAt)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-6">
            {selectedTx && (
              <div className="sticky top-24 rounded-3xl border border-purple-200 bg-white p-6 shadow-md sm:p-7">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-purple-100 pb-4">
                  <div>
                    <span
                      className={`inline-block rounded-full px-3 py-0.5 text-xs font-bold uppercase tracking-wider ${
                        selectedTx.status === "success"
                          ? "bg-emerald-100 text-emerald-800"
                          : selectedTx.status === "abandoned"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {selectedTx.status} • {selectedTx.domain.toUpperCase()}
                    </span>
                    <h3 className="mt-2 font-serif text-3xl font-bold text-zinc-950">
                      ₦{selectedTx.amountNaira.toLocaleString("en-NG")}
                    </h3>
                    <p className="mt-0.5 font-mono text-xs text-zinc-500">
                      Ref: {selectedTx.reference}
                    </p>
                  </div>

                  <div className="text-right text-xs text-zinc-500">
                    <p className="font-bold uppercase text-brand-purple">
                      {selectedTx.channel}
                    </p>
                    <p>{formatDate(selectedTx.paidAt || selectedTx.createdAt)}</p>
                    {selectedTx.feesNaira > 0 && (
                      <p>Fee: ₦{selectedTx.feesNaira.toLocaleString("en-NG")}</p>
                    )}
                  </div>
                </div>

                <div className="mt-4 space-y-2 rounded-2xl border border-purple-100 bg-brand-lavender/35 p-4 text-sm">
                  <p>
                    <span className="text-zinc-500">Customer:</span>{" "}
                    <strong className="text-zinc-900">
                      {selectedTx.customerName}
                    </strong>
                  </p>
                  <p>
                    <span className="text-zinc-500">Email:</span>{" "}
                    <strong className="text-zinc-900">
                      {selectedTx.customerEmail || "—"}
                    </strong>
                  </p>
                  <p>
                    <span className="text-zinc-500">Phone:</span>{" "}
                    <strong className="text-zinc-900">
                      {selectedTx.customerPhone || "Not provided"}
                    </strong>
                  </p>
                  <p>
                    <span className="text-zinc-500">Gateway Response:</span>{" "}
                    <strong className="text-zinc-800">
                      {selectedTx.gatewayResponse || "—"}
                    </strong>
                  </p>

                  {selectedTx.customerPhone && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      <a
                        href={`tel:${selectedTx.customerPhone}`}
                        className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-white px-3 py-1 text-xs font-bold text-brand-purple hover:bg-brand-lavender"
                      >
                        <Phone className="h-3 w-3" />
                        Call
                      </a>
                      <a
                        href={toWhatsAppUrl(
                          selectedTx.customerPhone,
                          selectedTx.customerName,
                          selectedTx.amountNaira
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-3 w-3" />
                        Follow Up (WhatsApp)
                      </a>
                    </div>
                  )}
                </div>

                {Object.keys(selectedTx.metadata).length > 0 && (
                  <div className="mt-5">
                    <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                      Payment Details / Metadata
                    </p>
                    <div className="mt-2 grid gap-2 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 text-xs sm:grid-cols-2">
                      {Object.entries(selectedTx.metadata)
                        .filter(
                          ([, val]) =>
                            val !== null &&
                            val !== undefined &&
                            String(val).trim() !== ""
                        )
                        .map(([key, val]) => (
                          <div key={key} className="min-w-0">
                            <p className="font-bold uppercase tracking-wider text-[10px] text-zinc-400">
                              {key}
                            </p>
                            <p className="break-words font-medium text-zinc-800">
                              {typeof val === "object"
                                ? JSON.stringify(val)
                                : String(val)}
                            </p>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
