/** Thrown by apiFetch when the server answers { success: false }. */
export class ApiClientError extends Error {
  constructor(code, message, status, details) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

/** fetch() wrapper for our { success, data, error } envelope. */
export async function apiFetch(url, init) {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    throw new ApiClientError("INTERNAL_ERROR", "Unexpected server response", res.status);
  }
  if (!body.success) {
    throw new ApiClientError(body.error.code, body.error.message, res.status, body.error.details);
  }
  return body.data;
}
