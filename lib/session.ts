/**
 * Anonymous session id, generated and stored client-side.
 *
 * There is no login — reviewers can open the URL and use the app immediately.
 * A per-browser id (localStorage) is sent with each request so the server can
 * group a visitor's screenings for the history sidebar without any accounts.
 */
const KEY = "caliber_sid";

export function getClientSessionId(): string {
  if (typeof window === "undefined") return "";
  let sid = window.localStorage.getItem(KEY);
  if (!sid) {
    sid =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `sid_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    window.localStorage.setItem(KEY, sid);
  }
  return sid;
}

export const SESSION_HEADER = "x-caliber-session";
