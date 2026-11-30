// Certificate connectivity, Phase 4: THE list-view certificate indicator — one treatment and one vocabulary on every
// surface that lists strengths (the public catalog overlay, the signed-out search dropdown, signed-in shop cards that
// name a single strength). It repeats the VERIFY autocomplete's own positive label, "Published certificate", in the
// same small caps, so the site says it one way.
//
// Positive only (owner decisions 2–4): it appears on a strength whose next lot to ship has a published certificate,
// and nothing appears otherwise — no negative label, no lot, laboratory, count or detail. Never on a compound as a
// whole. `tone`: "light" on white/paper (gold-ink, as in VERIFY), "dark" on the charcoal/navy surfaces (brand gold).
export function CertificateAvailable({ tone = "light", className = "" }: { tone?: "light" | "dark"; className?: string }) {
  return (
    <span
      className={`whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.12em] ${tone === "dark" ? "text-gold" : "text-gold-ink"} ${className}`}
      data-certificate-available
    >
      Published certificate
    </span>
  );
}
