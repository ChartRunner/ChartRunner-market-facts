import "server-only";
import { NextResponse } from "next/server";

import { SourceError } from "./server";

// Per-IP limit for the demo routes (in memory, per server instance): 60 requests a minute. IPv6 is grouped by /48.
const PER_MIN = 60;
const hits = new Map<string, { start: number; n: number }>();

function clientKey(request: Request): string {
  const raw = (request.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || "unknown";
  return raw.includes(":") ? raw.split(":").slice(0, 3).join(":") : raw;
}

export function limited(request: Request): NextResponse | null {
  const now = Date.now();
  const k = clientKey(request);
  const h = hits.get(k);
  if (!h || now - h.start >= 60_000) {
    if (hits.size > 10_000) hits.clear();
    hits.set(k, { start: now, n: 1 });
    return null;
  }
  h.n += 1;
  return h.n > PER_MIN ? NextResponse.json({ error: "rate_limited", message: "too many requests, try again in a minute" }, { status: 429 }) : null;
}

/** Query parameters: only the allowed names, each at most once and at most 100 characters. */
export function params(request: Request, allowed: readonly string[]): URLSearchParams | NextResponse {
  const q = new URL(request.url).searchParams;
  for (const [k, v] of q) {
    if (!allowed.includes(k) || q.getAll(k).length > 1 || v.length > 100) return NextResponse.json({ error: "bad_request", message: `unexpected parameter ${k}` }, { status: 400 });
  }
  return q;
}

export function ok(body: unknown): NextResponse {
  return NextResponse.json(body, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=60" } });
}

/** A failure names only what was checked; nothing internal leaves the server. */
export function failure(e: unknown): NextResponse {
  if (e instanceof SourceError) {
    const status = e.kind === "not_found" ? 404 : e.kind === "rate_limited" || e.kind === "busy" ? 503 : 502;
    return NextResponse.json({ error: e.kind, message: e.message }, { status });
  }
  return NextResponse.json({ error: "upstream", message: "market data source did not answer" }, { status: 502 });
}
