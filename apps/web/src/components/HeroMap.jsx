"use client";
import { useEffect, useRef, useState } from "react";

// A tiny night-time street map drawn in SVG. The car drives the route in a loop and the ETA bubble counts down.
const ROUTE = "M70 330 C 70 270, 130 260, 190 250 S 300 235, 320 175 S 330 90, 410 70 S 500 60, 540 40";
const TRIP_MINUTES = 8;
const LOOP_MS = 14000;

export default function HeroMap({ className = "" }) {
  const pathRef = useRef(null);
  const carRef = useRef(null);
  const [mins, setMins] = useState(TRIP_MINUTES);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const path = pathRef.current;
    const car = carRef.current;
    if (!path || !car) return;
    const len = path.getTotalLength();
    const place = (t) => {
      const p = path.getPointAtLength(len * t);
      const q = path.getPointAtLength(Math.min(len, len * t + 1));
      const angle = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
      car.setAttribute("transform", `translate(${p.x} ${p.y}) rotate(${angle})`);
    };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setReduced(still);
    if (still) {
      place(0.42);
      setMins(5);
      return;
    }
    let raf;
    let last = -1;
    const start = performance.now();
    const tick = (now) => {
      // ease in and out so the car looks like it pulls away and brakes, then it begins again
      const raw = ((now - start) % LOOP_MS) / LOOP_MS;
      const t = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
      place(t);
      const m = Math.max(1, Math.ceil((1 - t) * TRIP_MINUTES));
      if (m !== last) {
        last = m;
        setMins(m);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      className={`relative overflow-hidden rounded-3xl border border-line bg-ink-2 ${className}`}
      role="img"
      aria-label="A taxi driving to a pickup point, with the minutes left shown above it"
    >
      <svg viewBox="0 0 600 400" className="block h-full w-full" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id="blocks" width="60" height="60" patternUnits="userSpaceOnUse">
            <rect width="60" height="60" fill="#0f1530" />
            <rect x="4" y="4" width="52" height="52" rx="6" fill="#131a30" />
          </pattern>
        </defs>
        <rect width="600" height="400" fill="url(#blocks)" />
        {/* a river and a ring road, so it reads as a city and not a grid */}
        <path
          d="M-10 120 C 120 150, 210 60, 330 110 S 520 190, 610 150"
          stroke="#16264a"
          strokeWidth="26"
          fill="none"
          strokeLinecap="round"
        />
        <path d="M30 380 C 150 300, 380 330, 600 260" stroke="#26304f" strokeWidth="6" fill="none" />
        {/* route: a wide faint halo, then the line itself */}
        <path d={ROUTE} stroke="#22d3ee" strokeOpacity=".18" strokeWidth="14" fill="none" strokeLinecap="round" />
        <path
          ref={pathRef}
          d={ROUTE}
          stroke="#22d3ee"
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
          strokeDasharray="1 9"
        />
        {/* pickup and drop pins */}
        <circle cx="540" cy="40" r="9" fill="#3ddc97" />
        <circle cx="540" cy="40" r="16" fill="#3ddc97" fillOpacity=".2" />
        <rect x="62" y="322" width="16" height="16" rx="4" fill="#ffc72c" />
        {/* the car, seen from above */}
        <g ref={carRef}>
          <rect x="-15" y="-8" width="30" height="16" rx="6" fill="#ffc72c" stroke="#0b1020" strokeWidth="2" />
          <rect x="-4" y="-6" width="10" height="12" rx="3" fill="#0b1020" />
          <rect x="9" y="-5" width="4" height="10" rx="2" fill="#ffe9a8" />
        </g>
      </svg>
      <div className="absolute left-4 top-4 flex items-center gap-3 rounded-2xl border border-line bg-ink/90 px-4 py-3 backdrop-blur">
        <span className="relative flex h-2.5 w-2.5">
          {!reduced && (
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-go opacity-60" />
          )}
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-go" />
        </span>
        <div className="leading-tight">
          <p className="num font-display text-xl font-extrabold">{mins} min</p>
          <p className="text-xs text-mute">Rakesh is on the way</p>
        </div>
      </div>
    </div>
  );
}
