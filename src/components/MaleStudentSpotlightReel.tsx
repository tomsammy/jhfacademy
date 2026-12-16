import React from "react";
import Link from "next/link";
import { ArrowRight, ExternalLink, Play, Scissors, Sparkles } from "lucide-react";

const FACEBOOK_REEL_WATCH_URL = "https://fb.watch/Lx-DY-As2M/";
const FACEBOOK_REEL_EMBED_URL =
  "https://www.facebook.com/plugins/video.php?href=https%3A%2F%2Fwww.facebook.com%2Freel%2F1152613097598886%2F&show_text=false&width=360&t=0";

interface MaleStudentSpotlightReelProps {
  variant?: "dark" | "light";
}

export function MaleStudentSpotlightReel({
  variant = "light",
}: MaleStudentSpotlightReelProps) {
  const isDark = variant === "dark";

  return (
    <div
      className={`overflow-hidden rounded-3xl border p-6 shadow-xl sm:p-10 ${
        isDark
          ? "border-purple-700/40 bg-gradient-to-br from-purple-950/90 via-zinc-900 to-zinc-950 text-white"
          : "border-purple-200 bg-gradient-to-br from-brand-lavender/70 via-white to-brand-cream/70 text-zinc-950"
      }`}
    >
      <div className="grid items-center gap-8 lg:grid-cols-12">
        {/* Copy & Enrollment CTAs */}
        <div className="lg:col-span-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-gold px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-zinc-950">
              <Play className="h-3.5 w-3.5 fill-zinc-950" />
              Studio Video Spotlight • 0:41
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                isDark
                  ? "bg-white/10 text-purple-200"
                  : "bg-brand-purple/10 text-brand-purple"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              February 2027 Batch Open
            </span>
          </div>

          <h3 className="mt-4 font-serif text-3xl font-bold leading-tight sm:text-4xl">
            Meet Our First Male Design Student:{" "}
            <span className={isDark ? "text-brand-gold" : "text-brand-purple"}>
              Prosper Kuti
            </span>
          </h3>

          <p
            className={`mt-4 text-sm leading-relaxed sm:text-base ${
              isDark ? "text-zinc-300" : "text-zinc-700"
            }`}
          >
            We are excited to welcome{" "}
            <strong className={isDark ? "text-white" : "text-zinc-950"}>
              Prosper Kuti
            </strong>{" "}
            to the Julian House of Fashion Academy family in Ilorin — making
            history as our first male student to begin directly with{" "}
            <strong className={isDark ? "text-brand-gold" : "text-brand-purple"}>
              Male Fashion Design
            </strong>{" "}
            before expanding into female couture.
          </p>

          <p
            className={`mt-3 text-sm leading-relaxed sm:text-base ${
              isDark ? "text-zinc-300" : "text-zinc-700"
            }`}
          >
            Are you a male interested in mastering men&rsquo;s tailoring, female
            designs, or both? Join our structured{" "}
            <strong>Male Fashion Design (4 Months — ₦250,000)</strong> track
            for the <strong>February 2027 batch</strong>.
          </p>

          <div
            className={`mt-6 grid gap-3 rounded-2xl border p-4 text-xs sm:grid-cols-2 ${
              isDark
                ? "border-white/15 bg-white/5 text-purple-100"
                : "border-purple-200 bg-white text-zinc-700"
            }`}
          >
            <div className="flex items-start gap-2.5">
              <Scissors
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  isDark ? "text-brand-gold" : "text-brand-purple"
                }`}
              />
              <div>
                <p
                  className={`font-bold ${
                    isDark ? "text-white" : "text-zinc-900"
                  }`}
                >
                  Structured Menswear Drafting
                </p>
                <p className="mt-0.5">
                  Senator wear, kaftans, trousers (zip flaps &amp; pockets), and
                  men&rsquo;s shirts.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Sparkles
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  isDark ? "text-brand-gold" : "text-brand-purple"
                }`}
              />
              <div>
                <p
                  className={`font-bold ${
                    isDark ? "text-white" : "text-zinc-900"
                  }`}
                >
                  February 2027 Batch Enrollment
                </p>
                <p className="mt-0.5">
                  Secure your slot online with the one-time ₦10,000 registration
                  fee.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-3.5">
            <Link
              href="/register?program=male-fashion"
              className="inline-flex items-center gap-2 rounded-full bg-brand-gold px-6 py-3.5 text-sm font-bold text-zinc-950 shadow-lg transition hover:bg-amber-300"
            >
              Enroll in Male Fashion Design
              <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href={FACEBOOK_REEL_WATCH_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-2 rounded-full border px-5 py-3.5 text-sm font-bold transition ${
                isDark
                  ? "border-white/30 bg-white/10 text-white hover:bg-white/20"
                  : "border-brand-purple bg-white text-brand-purple hover:bg-brand-lavender"
              }`}
            >
              Watch on Facebook
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>

        {/* Vertical 9:16 Facebook Reel Player */}
        <div className="flex justify-center lg:col-span-5">
          <div className="w-full max-w-[330px] overflow-hidden rounded-3xl border-2 border-brand-gold/50 bg-zinc-950 shadow-2xl">
            <div className="aspect-[9/16] w-full bg-black">
              <iframe
                src={FACEBOOK_REEL_EMBED_URL}
                title="Meet Our First Male Design Student — Prosper Kuti at Julian House of Fashion Academy"
                className="h-full w-full border-0"
                allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
                allowFullScreen
                loading="lazy"
              />
            </div>
            <div className="flex items-center justify-between border-t border-zinc-800 bg-zinc-950 px-4 py-2.5 text-[11px] text-zinc-300">
              <span className="font-semibold text-white">
                JHF Academy Reel • Prosper Kuti
              </span>
              <a
                href={FACEBOOK_REEL_WATCH_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-brand-gold hover:underline"
              >
                Open FB →
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
