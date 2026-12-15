"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { rideKey, type RideView } from "@/hooks/useRide";
import { apiFetch } from "@/lib/api-client";

const LABELS = ["", "Poor", "Below average", "Okay", "Good", "Excellent"];

export function Stars({ score }: { score: number }) {
  return (
    <span aria-label={`${score} out of 5 stars`} className="text-brand">
      {"★".repeat(score)}
      <span className="text-faint">{"★".repeat(5 - score)}</span>
    </span>
  );
}

export function RatingForm({ ride }: { ride: RideView }) {
  const queryClient = useQueryClient();
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState("");
  const rate = useMutation({
    mutationFn: () =>
      apiFetch<{ rating: NonNullable<RideView["rating"]> }>(`/api/rides/${ride.id}/rate`, {
        method: "POST",
        body: JSON.stringify({ score, comment: comment.trim() || undefined }),
      }),
    onSuccess: ({ rating }) => {
      queryClient.setQueryData(rideKey(ride.id), { ...ride, rating });
      void queryClient.invalidateQueries({ queryKey: ["rides"] });
    },
  });

  if (ride.rating) {
    return (
      <div className="rounded-xl border border-line p-3 text-sm">
        <p className="text-muted">You rated this trip</p>
        <p className="text-lg">
          <Stars score={ride.rating.score} />
        </p>
        {ride.rating.comment && <p className="text-ink">“{ride.rating.comment}”</p>}
      </div>
    );
  }

  return (
    <form
      className="space-y-3 rounded-xl border border-line p-3"
      onSubmit={(e) => {
        e.preventDefault();
        rate.mutate();
      }}
    >
      <p className="font-semibold text-ink">How was your trip with {ride.driver?.name}?</p>
      <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={score === n}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            onClick={() => setScore(n)}
            className={`text-3xl transition ${n <= score ? "text-brand" : "text-faint hover:text-brand/60"}`}
          >
            ★
          </button>
        ))}
        <span className="ml-2 text-sm text-muted">{LABELS[score]}</span>
      </div>
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={500}
        rows={2}
        placeholder="Add a comment (optional)"
        className="w-full rounded-xl border border-line-strong px-3 py-2 text-sm focus:border-ink focus:outline-none"
      />
      {rate.isError && <Alert>{rate.error.message}</Alert>}
      <Button type="submit" className="w-full" disabled={score === 0} loading={rate.isPending}>
        Submit rating
      </Button>
    </form>
  );
}
