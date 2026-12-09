import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../../proxy";
import { ACCESS_HEADER } from "../access";

const PW = "test-only-password";
const req = (path: string, opts: { password?: string; claim?: string } = {}) => {
  const headers = new Headers({ host: "www.example.test" });
  if (opts.password !== undefined) headers.set("authorization", "Basic " + Buffer.from(`x:${opts.password}`).toString("base64"));
  if (opts.claim) headers.set(ACCESS_HEADER, opts.claim);
  return new NextRequest(new URL(path, "https://www.example.test"), { headers });
};
// NextResponse.next/rewrite pass request headers on as x-middleware-request-<name>.
const access = (res: Response) => res.headers.get(`x-middleware-request-${ACCESS_HEADER}`);
const rewrite = (res: Response) => res.headers.get("x-middleware-rewrite");

describe("password gate", () => {
  afterEach(() => {
    delete process.env.SITE_PASSWORD;
    delete process.env.REVIEW_HOSTS;
  });

  it("opens the homepage and its live figures to everyone", () => {
    process.env.SITE_PASSWORD = PW;
    for (const p of ["/", "/api/pulse"]) {
      const res = proxy(req(p));
      expect(res.status).toBe(200);
      expect(access(res)).toBe("public");
      expect(rewrite(res)).toBeNull();
    }
  });

  it("shows the restricted notice, not a password box, on every other page", () => {
    process.env.SITE_PASSWORD = PW;
    for (const p of ["/protocol", "/ledger/blocks", "/wallets", "/overview", "/address/abc"]) {
      const res = proxy(req(p));
      expect(res.headers.get("www-authenticate")).toBeNull();
      expect(rewrite(res)).toContain("/restricted");
    }
  });

  it("answers 401 on the site's other API routes", () => {
    process.env.SITE_PASSWORD = PW;
    expect(proxy(req("/api/v1/supply")).status).toBe(401);
  });

  it("asks for the password at sign-in and returns home once it is right", () => {
    process.env.SITE_PASSWORD = PW;
    expect(proxy(req("/signin")).status).toBe(401);
    expect(proxy(req("/signin", { password: "wrong" })).status).toBe(401);
    const ok = proxy(req("/signin", { password: PW }));
    expect(ok.status).toBe(307);
    expect(ok.headers.get("location")).toBe("https://www.example.test/");
  });

  it("lets the team see everything", () => {
    process.env.SITE_PASSWORD = PW;
    const res = proxy(req("/wallets", { password: PW }));
    expect(access(res)).toBe("team");
    expect(rewrite(res)).toBeNull();
  });

  it("never trusts an access header sent by the browser", () => {
    process.env.SITE_PASSWORD = PW;
    expect(access(proxy(req("/", { claim: "team" })))).toBe("public");
    expect(rewrite(proxy(req("/wallets", { claim: "team" })))).toContain("/restricted");
  });

  it("is open to all when no password is set (local development)", () => {
    expect(access(proxy(req("/wallets")))).toBe("team");
  });
});
