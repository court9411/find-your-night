/**
 * One-line consent notice shown directly under a sign-up / check-in button.
 * Links open in a new tab so a half-finished check-in or email step isn't lost.
 * Text color stays at text-muted (#B9B9C7) — readable, not faint.
 */
const linkClass = "font-semibold text-foreground underline underline-offset-2";

export default function LegalNotice({ className = "" }: { className?: string }) {
  return (
    <p className={`text-center text-[13px] leading-snug text-muted ${className}`}>
      By continuing, you confirm you&apos;re 21+ and agree to the{" "}
      <a href="/terms" target="_blank" rel="noopener" className={linkClass}>Terms</a> and{" "}
      <a href="/privacy" target="_blank" rel="noopener" className={linkClass}>Privacy Policy</a>.
    </p>
  );
}
