// The ride lifecycle as data. Every status change in the API is checked against
// this table (see docs/ARCHITECTURE.md section 3).
export const ALLOWED = {
  SCHEDULED: ["REQUESTED", "CANCELLED", "NO_DRIVER"],
  REQUESTED: ["ACCEPTED", "CANCELLED", "NO_DRIVER"],
  ACCEPTED: ["ARRIVED", "CANCELLED"],
  ARRIVED: ["STARTED", "CANCELLED"],
  STARTED: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_DRIVER: [],
};

export function canTransition(from, to) {
  return ALLOWED[from].includes(to);
}

/** Statuses a ride may be in right before moving to `to` (used in WHERE clauses). */
export function allowedFrom(to) {
  return Object.keys(ALLOWED).filter((s) => ALLOWED[s].includes(to));
}

export function isTerminal(status) {
  return ALLOWED[status].length === 0;
}

/** Who may cancel, and from which statuses. */
export const CANCELLABLE_BY = {
  RIDER: ["SCHEDULED", "REQUESTED", "ACCEPTED", "ARRIVED"],
  DRIVER: ["ACCEPTED", "ARRIVED"],
};
