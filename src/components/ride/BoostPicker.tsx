import { FARE_BOOST_OPTIONS_RUPEES } from "@/lib/constants";

/** "+₹10 / +₹20 / +₹30": extra money the rider offers so drivers accept sooner. */
export function BoostPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (rupees: number) => void;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-medium text-ink-soft">Get a driver faster</legend>
      <div className="flex gap-1.5">
        {FARE_BOOST_OPTIONS_RUPEES.map((rupees) => (
          <button
            key={rupees}
            type="button"
            aria-pressed={value === rupees}
            onClick={() => onChange(rupees)}
            className={`flex-1 rounded-lg border px-2 py-1.5 text-sm font-semibold transition ${value === rupees ? "border-ink bg-brand text-on-brand" : "border-line bg-surface text-ink hover:bg-sunken"}`}
          >
            {rupees === 0 ? "No boost" : `+₹${rupees}`}
          </button>
        ))}
      </div>
      {value > 0 && (
        <p className="text-xs text-muted">
          Your driver gets the extra ₹{value}, and your request goes to more drivers nearby.
        </p>
      )}
    </fieldset>
  );
}
