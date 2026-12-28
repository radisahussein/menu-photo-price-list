import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createHandler } from "../src/handler";

const get = (method = "GET", e: Record<string, unknown> = {}) =>
  createHandler()(new Request("https://menu.test/", { method }), { ...env, ...e } as any);

describe("GET /", () => {
  it("serves the page with a nonce policy that allows only Turnstile beyond itself", async () => {
    const res = await get("GET", { TURNSTILE_SITEKEY: "0x4AAA-site" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const csp = res.headers.get("content-security-policy")!;
    const nonce = /script-src 'nonce-([^']+)'/.exec(csp)![1];
    const html = await res.text();
    expect(html.match(/<script nonce="[^"]+"/g)).toHaveLength(2);
    expect(html).toContain(`<script nonce="${nonce}">`);
    expect(html).toContain(`<style nonce="${nonce}">`);
    expect(html).not.toMatch(/ on\w+=/);
    expect(csp).toContain("connect-src 'self'");
    expect(csp).not.toContain("unsafe-inline");
    expect(html).toContain('"sitekey":"0x4AAA-site"');
  });

  it("links the repository and Cheap Eats, and shows the 500-character limit and the scoreboard", async () => {
    const html = await (await get("GET", { REPO_URL: "https://github.com/x/y", CHEAP_EATS_URL: "https://eats.example" })).text();
    expect(html).toContain('href="https://github.com/x/y"');
    expect(html).toContain('href="https://eats.example"');
    expect(html).toContain('"limit":500');
    expect(html).toContain("gemma-4-26b-a4b-it");
    expect(html).toContain('id="credits"');
  });

  it("leaves a footer link out when its address is not set", async () => {
    const html = await (await get("GET")).text();
    expect(html).not.toContain("Source code on GitHub");
    expect(html).toContain('href="#credits"');
  });

  it("allows its own fonts in the policy", async () => {
    expect((await get("GET", {})).headers.get("content-security-policy")).toContain("font-src 'self'");
  });

  it("cannot be broken out of the config block by a site key", async () => {
    const html = await (await get("GET", { TURNSTILE_SITEKEY: "</script><b>" })).text();
    expect(html).not.toContain("</script><b>");
  });

  it("answers HEAD without a body and does not serve the page to POST", async () => {
    const head = await get("HEAD");
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    expect((await get("POST")).status).toBe(404);
  });
});
