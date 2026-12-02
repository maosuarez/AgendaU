const getApiUrl = (endpoint: string): string => {
  // Empty string → use the /backend proxy (same-origin, no CORS).
  // Set NEXT_PUBLIC_API_URL to an external URL only when the backend
  // is exposed directly (e.g. local dev without Docker).
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || "/backend"
  return `${baseUrl}${endpoint}`
}

export { getApiUrl }

// Message of a caught value of unknown type, with a fallback for non-Error throws
const getErrorMessage = (err: unknown, fallback: string): string =>
  err instanceof Error && err.message ? err.message : fallback

export { getErrorMessage }
