import type { Metadata } from "next";
import { StudentPortalClient } from "@/components/StudentPortalClient";

export const metadata: Metadata = {
  title: "Student Portal — Check Paid Fees & Pay Balance",
  description:
    "Julian House of Fashion Academy Student Portal. Check your total fees paid, view your remaining tuition balance, print receipts, and pay your balance online via Paystack.",
};

export default function StudentPortalPage() {
  return (
    <div className="bg-brand-cream/40 py-12 sm:py-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="no-print mb-10 text-center">
          <span className="inline-block rounded-full bg-brand-lavender px-3.5 py-1 text-xs font-bold uppercase tracking-widest text-brand-purple">
            JHF Academy • Student Self-Service Portal
          </span>
          <h1 className="mt-3 font-serif text-4xl font-bold text-zinc-950 sm:text-5xl">
            Student Fee &amp; Balance Portal
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-zinc-600 sm:text-base">
            Track everything you have paid so far, verify your remaining course
            balance, download or print official receipts, and complete any balance
            payment anytime via Paystack.
          </p>
        </div>

        <StudentPortalClient />
      </div>
    </div>
  );
}
