import HeroMap from "./HeroMap";

/** Two columns on desktop: the form on the left, a calm brand panel on the right. Mobile shows only the form. */
export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl gap-10 px-4 py-10 lg:grid-cols-[minmax(0,26rem)_1fr] lg:items-center lg:gap-16">
      <div>
        <h1 className="text-3xl font-extrabold sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-2 text-mute">{subtitle}</p>}
        <div className="mt-7">{children}</div>
        {footer && <p className="mt-6 text-sm text-mute">{footer}</p>}
      </div>
      <aside className="hidden lg:block" aria-hidden="true">
        <HeroMap className="aspect-[4/3] w-full" />
        <p className="mt-5 max-w-md font-display text-2xl font-bold leading-snug">
          The fare is locked before you book. If the trip is longer than promised, the app notices before you have to
          complain.
        </p>
      </aside>
    </div>
  );
}
