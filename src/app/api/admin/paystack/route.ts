import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/adminAuth";

export interface PaystackTransactionItem {
  id: number;
  reference: string;
  domain: string;
  status: string;
  amountNaira: number;
  feesNaira: number;
  currency: string;
  channel: string;
  paidAt: string;
  createdAt: string;
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  gatewayResponse: string;
  metadata: Record<string, unknown>;
}

function safeParseMetadata(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return {};
}

function strVal(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

export async function GET(request: NextRequest) {
  const authenticated = await isAdminAuthenticated();
  if (!authenticated) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secretKey) {
    return NextResponse.json(
      { error: "PAYSTACK_SECRET_KEY is not configured." },
      { status: 500 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const pageParam = Math.max(1, Number(searchParams.get("page") || 1));
    const statusParam = searchParams.get("status")?.trim() || "";

    const txUrl = new URL("https://api.paystack.co/transaction");
    txUrl.searchParams.set("perPage", "100");
    txUrl.searchParams.set("page", String(pageParam));
    if (
      statusParam &&
      ["success", "failed", "abandoned"].includes(statusParam)
    ) {
      txUrl.searchParams.set("status", statusParam);
    }

    const headers = {
      Authorization: `Bearer ${secretKey}`,
    };

    const [txRes, totalsRes] = await Promise.all([
      fetch(txUrl.toString(), { headers, cache: "no-store" }),
      fetch("https://api.paystack.co/transaction/totals", {
        headers,
        cache: "no-store",
      }),
    ]);

    const txJson = await txRes.json();
    const totalsJson = await totalsRes.json();

    if (!txRes.ok || !txJson?.status) {
      return NextResponse.json(
        {
          error:
            txJson?.message ||
            "Failed to fetch transactions from Paystack.",
        },
        { status: txRes.status || 502 }
      );
    }

    const rawList = Array.isArray(txJson.data)
      ? (txJson.data as Record<string, unknown>[])
      : [];

    const transactions: PaystackTransactionItem[] = rawList.map((tx) => {
      const metadata = safeParseMetadata(tx.metadata);
      const customer =
        tx.customer && typeof tx.customer === "object"
          ? (tx.customer as Record<string, unknown>)
          : {};

      const customerFullName = [
        strVal(customer.first_name),
        strVal(customer.last_name),
      ]
        .filter(Boolean)
        .join(" ");

      const metaName =
        strVal(metadata.fullName) ||
        strVal(metadata.full_name) ||
        strVal(metadata.name);

      const metaPhone =
        strVal(metadata.phoneNumber) ||
        strVal(metadata.whatsappNumber) ||
        strVal(metadata.phone);

      return {
        id: Number(tx.id || 0),
        reference: strVal(tx.reference),
        domain: strVal(tx.domain) || (secretKey.startsWith("sk_live_") ? "live" : "test"),
        status: strVal(tx.status) || "unknown",
        amountNaira: Math.round(Number(tx.amount || 0) / 100),
        feesNaira: Math.round(Number(tx.fees || 0) / 100),
        currency: strVal(tx.currency) || "NGN",
        channel: strVal(tx.channel) || "unknown",
        paidAt: strVal(tx.paid_at),
        createdAt: strVal(tx.created_at),
        customerEmail: strVal(customer.email),
        customerName: metaName || customerFullName || strVal(customer.email) || "Customer",
        customerPhone: metaPhone || strVal(customer.phone),
        gatewayResponse: strVal(tx.gateway_response) || strVal(tx.message),
        metadata,
      };
    });

    const totalsData = totalsJson?.status && totalsJson?.data ? totalsJson.data : {};

    return NextResponse.json({
      mode: secretKey.startsWith("sk_live_") ? "live" : "test",
      transactions,
      meta: txJson.meta || {
        total: transactions.length,
        page: pageParam,
        pageCount: 1,
      },
      totals: {
        totalTransactions: Number(totalsData.total_transactions || 0),
        totalVolumeNaira: Math.round(
          Number(totalsData.total_volume || 0) / 100
        ),
        pendingTransfersNaira: Math.round(
          Number(totalsData.pending_transfers || 0) / 100
        ),
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Error connecting to Paystack API.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
