import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_HEADER, PUBLIC_PATHS, SIGNIN_PATH } from "./lib/access";

/*
 * Password gate (HTTP Basic auth), on whenever SITE_PASSWORD is set.
 *
 * The homepage is open to everyone. Every other page is a restricted area: a visitor without
 * the password sees the "still restricted" page instead (no browser password box), and the
 * team signs in once at SIGNIN_PATH, after which the browser sends the password on every page.
 *
 * The password lives ONLY in the host's environment. This repo is public, so it must never
 * be committed, not even as a hash. Any username is accepted; only the password is checked.
 * Basic auth was chosen over a login page because it needs no cookie and no client code, and
 * the browser sends it on same-origin fetches, so the block pill keeps working.
 *
 * Unset SITE_PASSWORD to open the site (local dev runs open by default).
 *
 * Review hosts: REVIEW_HOSTS is a comma-separated list of hostnames that skip the password,
 * for handing the site to reviewers (including browsing agents that cannot send a password)
 * without giving out the password. Each is a random, unlisted address; it is kept only in the
 * host's environment, never in this public repo, and removing it closes access at once. Every
 * response on a review host carries noindex, nofollow, which keeps it out of search results.
 * Its robots.txt ALLOWS everything: review agents obey robots.txt, and a Disallow would also
 * stop crawlers from ever seeing the noindex header.
 */

const digest = (s: string) => createHash("sha256").update(s).digest();

function passwordFrom(header: string | null): string | null {
  if (!header?.startsWith("Basic ")) return null;
  try {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    const i = decoded.indexOf(":");
    return i < 0 ? null : decoded.slice(i + 1);
  } catch {
    return null;
  }
}

const reviewHosts = (): Set<string> =>
  new Set((process.env.REVIEW_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean));

function requestHost(req: NextRequest): string {
  const raw = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "";
  return raw.split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
}

/** Pass the request on, with the access header set by us and never by the browser. */
function pass(req: NextRequest, team: boolean, rewriteTo?: string) {
  const headers = new Headers(req.headers);
  headers.set(ACCESS_HEADER, team ? "team" : "public");
  const res = rewriteTo ? NextResponse.rewrite(new URL(rewriteTo, req.url), { request: { headers } }) : NextResponse.next({ request: { headers } });
  if (!team) res.headers.set("Vary", "Authorization");
  return res;
}

function challenge() {
  return new NextResponse("Password required.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Karma Network", charset="UTF-8"', "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}

export function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (reviewHosts().has(requestHost(req))) {
    if (path === "/robots.txt") {
      return new NextResponse("User-agent: *\nAllow: /\n", { headers: { "Content-Type": "text/plain", "X-Robots-Tag": "noindex, nofollow" } });
    }
    const res = path === SIGNIN_PATH ? NextResponse.redirect(new URL("/", req.url)) : pass(req, true);
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }
  const expected = process.env.SITE_PASSWORD;
  const given = passwordFrom(req.headers.get("authorization"));
  // Compare digests so the comparison is constant-time whatever the lengths.
  const team = !expected || (given !== null && timingSafeEqual(digest(given), digest(expected)));

  if (path === SIGNIN_PATH) return team ? NextResponse.redirect(new URL("/", req.url)) : challenge();
  if (team || PUBLIC_PATHS.has(path)) return pass(req, team);
  // A restricted area: the API answers 401, a page shows the restricted notice.
  if (path.startsWith("/api/")) return challenge();
  const res = pass(req, false, "/restricted");
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
}

// Everything passes through the gate except the hashed build assets, which hold no content.
export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
