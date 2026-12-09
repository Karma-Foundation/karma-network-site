/*
 * Who is looking: the public, or the team.
 *
 * The proxy (src/proxy.ts) decides once per request and writes the answer into this request
 * header, overwriting anything the browser sent, so a visitor cannot claim team access by
 * sending the header themselves.
 */
export const ACCESS_HEADER = "x-kn-access";

/** Paths anyone may open. Everything else is a restricted area for the public. */
export const PUBLIC_PATHS = new Set(["/", "/restricted", "/api/pulse", "/robots.txt", "/icon.svg", "/favicon.ico"]);

/** The path that asks for the team password, then returns to the homepage. */
export const SIGNIN_PATH = "/signin";
