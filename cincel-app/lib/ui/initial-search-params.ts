/**
 * The URL's query string as it is right now, for state initializers that read
 * a deep link once (`useState(() => ...)`). Unlike `useSearchParams` it does
 * not subscribe, so a later URL change does not re-render the caller (#1313).
 * Empty on the server.
 */
export function initialSearchParams(): URLSearchParams {
  return new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
}
