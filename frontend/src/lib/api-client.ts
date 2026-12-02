

const getApiUrl = (endpoint: string): string => {
  // Empty string → use the /backend proxy (same-origin, no CORS).
  // Set NEXT_PUBLIC_API_URL to an external URL only when the backend
  // is exposed directly (e.g. local dev without Docker).
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "/backend"
  return `${baseUrl}${endpoint}`
}

export { getApiUrl }

// ---------------------------------------------------------------------------
// Error messages
//
// Policy: say WHAT went wrong so the user can act on it, but never expose
// internals. The backend only puts safe, user-facing text in `detail` for
// 4xx responses; 5xx details are never shown (they could leak internals).
// ---------------------------------------------------------------------------

export const NETWORK_ERROR_MESSAGE =
  "Can't reach the server. Check your internet connection and try again."
export const SESSION_EXPIRED_MESSAGE = "Your session has expired. Please log in again."
export const FORBIDDEN_MESSAGE = "You don't have permission to do this."
export const RATE_LIMITED_MESSAGE = "Too many attempts. Wait a moment and try again."
export const SERVER_ERROR_MESSAGE =
  "The server ran into a problem. Please try again in a few minutes."

interface ValidationIssue {
  loc?: unknown[]
  msg?: string
}

// Turn FastAPI's 422 list into one readable line: "password: Must include a number"
function formatValidationIssues(issues: ValidationIssue[]): string | null {
  const lines = issues
    .filter((i) => typeof i?.msg === "string")
    .slice(0, 3)
    .map((i) => {
      // Pydantic prefixes custom validator messages with "Value error, "
      const msg = (i.msg as string).replace(/^Value error,\s*/i, "")
      const field = Array.isArray(i.loc) ? i.loc[i.loc.length - 1] : undefined
      return typeof field === "string" && field !== "body" ? `${field}: ${msg}` : msg
    })
  return lines.length > 0 ? lines.join(" · ") : null
}

/**
 * User-facing message for a failed (non-2xx) response.
 *
 * @param fallback  what failed, in the user's terms (e.g. "Couldn't save the course.")
 * @param overrides per-status messages for this screen (e.g. login's 401)
 */
export async function apiErrorMessage(
  response: Response,
  fallback: string,
  overrides: Partial<Record<number, string>> = {},
): Promise<string> {
  const { status } = response
  if (overrides[status]) return overrides[status] as string

  if (status >= 500) return SERVER_ERROR_MESSAGE
  if (status === 401) return SESSION_EXPIRED_MESSAGE
  if (status === 429) return RATE_LIMITED_MESSAGE

  const data = await response.json().catch(() => null)
  const detail = data?.detail
  if (typeof detail === "string" && detail.trim()) return detail
  if (Array.isArray(detail)) {
    const formatted = formatValidationIssues(detail)
    if (formatted) return formatted
  }
  if (status === 403) return FORBIDDEN_MESSAGE
  return fallback
}

/**
 * Message for a caught value: fetch's network failure (TypeError) becomes the
 * connection message; an Error we threw keeps its message; anything else
 * gets the fallback.
 */
export function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof TypeError) return NETWORK_ERROR_MESSAGE
  return err instanceof Error && err.message ? err.message : fallback
}
