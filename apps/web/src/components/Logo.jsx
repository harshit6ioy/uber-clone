// The mark is a taxi seen from the front, with its roof light on.
export default function Logo({ size = 28, text = true }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <rect x="9" y="2.5" width="14" height="7" rx="3.5" fill="#ffc72c" />
        <rect x="11.5" y="4.5" width="9" height="3" rx="1.5" fill="#0b1020" />
        <path
          d="M5 16.5c0-1.4.9-2.7 2.2-3.2L10 12h12l2.8 1.3c1.3.5 2.2 1.8 2.2 3.2V24a2 2 0 0 1-2 2h-1.5a2 2 0 0 1-2-2v-1h-9v1a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7.5Z"
          fill="#ffc72c"
        />
        <path d="M10.6 13.6h10.8l1.5 3.4H9.1l1.5-3.4Z" fill="#0b1020" />
        <circle cx="9.6" cy="20" r="1.6" fill="#0b1020" />
        <circle cx="22.4" cy="20" r="1.6" fill="#0b1020" />
      </svg>
      {text && <span className="font-display text-xl font-extrabold tracking-tight">RideX</span>}
    </span>
  );
}
