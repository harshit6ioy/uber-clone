export function ComingSoon({ title, phase, text }: { title: string; phase: string; text: string }) {
  return (
    <section className="rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center">
      <p className="text-xs font-semibold tracking-wide text-emerald-600 uppercase">{phase}</p>
      <h1 className="mt-2 text-2xl font-bold text-zinc-900">{title}</h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-zinc-600">{text}</p>
    </section>
  );
}
