export function Alert({
  children,
  tone = "error",
}: {
  children: React.ReactNode;
  tone?: "error" | "info";
}) {
  const cls =
    tone === "error"
      ? "border-danger/30 bg-danger-soft text-danger"
      : "border-line bg-brand-soft text-ink";
  return (
    <div role="alert" className={`rounded-xl border px-3.5 py-2.5 text-sm ${cls}`}>
      {children}
    </div>
  );
}
