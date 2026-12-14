export function Alert({
  children,
  tone = "error",
}: {
  children: React.ReactNode;
  tone?: "error" | "info";
}) {
  const cls =
    tone === "error"
      ? "border-red-200 bg-red-50 text-red-700"
      : "border-emerald-200 bg-emerald-50 text-emerald-800";
  return (
    <div role="alert" className={`rounded-xl border px-3.5 py-2.5 text-sm ${cls}`}>
      {children}
    </div>
  );
}
