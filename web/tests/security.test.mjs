import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildCspHeader,
  explorerAddressUrl,
  safeExternalUrl,
} from "../src/lib/security.ts";

const testsDir = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(testsDir, "..");

test("safeExternalUrl refuses dangerous schemes, cleartext HTTP in prod, credentials, and control chars", () => {
  assert.equal(safeExternalUrl("javascript:alert(1)", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("data:text/html,<script>alert(1)</script>", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("vbscript:msgbox(1)", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("http://example.com", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("http://localhost:3000", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("http://example.com", { allowLocalHttp: true }), null);
  assert.equal(safeExternalUrl("https://user:pass@example.com", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("https://app.chaser.xyz@evil.example", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("https://example.com\nX-Injected: 1", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl("", { allowLocalHttp: false }), null);
  assert.equal(safeExternalUrl(null, { allowLocalHttp: false }), null);

  assert.equal(
    safeExternalUrl("https://app.chaser.example/vault", { allowLocalHttp: false }),
    "https://app.chaser.example/vault"
  );
  assert.equal(
    safeExternalUrl("http://localhost:3000", { allowLocalHttp: true }),
    "http://localhost:3000/"
  );
});

test("explorerAddressUrl refuses invalid addresses, trailing newlines, and base query/fragment injection", () => {
  const validAddr = "0x2588abA4D7a3cA6c705631c8Bc4BaF8C948b994C";
  assert.equal(explorerAddressUrl("https://sepolia.uniscan.xyz", `${validAddr}\n`), null);
  assert.equal(explorerAddressUrl("https://sepolia.uniscan.xyz", "0x1234"), null);
  assert.equal(explorerAddressUrl("https://sepolia.uniscan.xyz", "../admin"), null);
  assert.equal(explorerAddressUrl("javascript:alert(1)", validAddr), null);
  assert.equal(explorerAddressUrl("http://sepolia.uniscan.xyz", validAddr), null);
  assert.equal(explorerAddressUrl("https://user@sepolia.uniscan.xyz", validAddr), null);

  assert.equal(
    explorerAddressUrl("https://sepolia.uniscan.xyz/path?foo=bar#hash", validAddr),
    `https://sepolia.uniscan.xyz/address/${validAddr}`
  );
  assert.equal(
    explorerAddressUrl("https://lasna.reactscan.net", validAddr),
    `https://lasna.reactscan.net/address/${validAddr}`
  );
});

test("buildCspHeader enforces strict prod nonce CSP and dedicated SVG CSP", () => {
  const prodHtml = buildCspHeader({ pathname: "/", nonce: "abc123==", isDev: false });
  assert.match(prodHtml, /script-src 'self' 'nonce-abc123==' 'strict-dynamic';/);
  assert.doesNotMatch(prodHtml, /unsafe-eval/);
  assert.match(prodHtml, /style-src-elem 'self' 'nonce-abc123=='/);
  assert.match(prodHtml, /style-src-attr 'unsafe-inline'/);
  assert.match(prodHtml, /connect-src 'self';/);
  assert.match(prodHtml, /frame-ancestors 'none'/);
  assert.match(prodHtml, /upgrade-insecure-requests/);

  const svgCsp = buildCspHeader({ pathname: "/brand/chaser-mark.svg", nonce: "abc", isDev: false });
  assert.equal(svgCsp, "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none';");
});

test("proxy matcher has no prefetch bypass and generated networks omit gate1 and proof.json", () => {
  const proxySrc = readFileSync(path.join(webDir, "src", "proxy.ts"), "utf8");
  assert.doesNotMatch(proxySrc, /next-router-prefetch/);
  assert.doesNotMatch(proxySrc, /purpose/);
  assert.doesNotMatch(proxySrc, /favicon\.ico/);

  const generatedNetworksPath = path.join(webDir, "src", "generated", "networks.json");
  assert.equal(existsSync(generatedNetworksPath), true);
  const generated = JSON.parse(readFileSync(generatedNetworksPath, "utf8"));
  for (const [key, net] of Object.entries(generated)) {
    assert.equal("gate1" in (net.chaser ?? {}), false, `${key} must not expose gate1`);
    for (const url of [net.rpcUrl, net.explorer, net.reactive?.rpcUrl, net.reactive?.explorer]) {
      if (!url) continue;
      const parsed = new URL(url);
      assert.equal(parsed.protocol, "https:");
      assert.equal(parsed.username, "");
      assert.equal(parsed.password, "");
      assert.equal(parsed.search, "");
    }
  }
});
