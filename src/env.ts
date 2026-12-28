export interface Env {
  /** Absent in tests, which pass their own model runner. */
  AI: Ai;
  DB: D1Database;
  READ_MODEL: string;
  CHECK_MODEL: string;
  POOL_UNITS: string;
  PUBLIC_DAILY: string;
  VISITOR_DAILY: string;
  TURNSTILE_SECRET?: string;
  /** Public Turnstile widget key for the page; without it the page cannot read photos. */
  TURNSTILE_SITEKEY?: string;
  REPO_URL?: string;
  CHEAP_EATS_URL?: string;
}
