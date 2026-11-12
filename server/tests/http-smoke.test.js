const { before, after, test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

// The app imports DB-backed controllers at module load. Supply inert connection
// settings so these HTTP tests never load or contact the developer's database.
process.env.DB_HOST = "127.0.0.1";
process.env.DB_USER = "mbstore_test_only";
process.env.DB_PASSWORD = "not-a-real-password";
process.env.DB_NAME = "mbstore_test_only";
process.env.CLIENT_URL = "http://allowed.example.test";

const app = require("../src/app");
const publicDir = path.resolve(__dirname, "../public");
let server;
let origin;

before(async () => {
  server = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

test("all declared public, role, and support page deep links serve the SPA", async () => {
  const routes = [
    "/", "/catalogue", "/companies", "/login", "/register", "/forgot-password", "/reset-password/token",
    "/customer/home", "/customer/profile", "/customer/settings", "/customer/quotations", "/customer/notifications", "/customer/wishlist", "/customer/support",
    "/seller", "/seller/dashboard", "/seller/profile", "/seller/products", "/seller/products/new", "/seller/products/12/edit", "/seller/quotations", "/seller/notifications", "/seller/manufacturers", "/seller/support", "/seller/leads", "/seller/company", "/seller/reports", "/seller/settings", "/seller/stock", "/seller/help",
    "/manufacturer", "/manufacturer/profile", "/manufacturer/notifications", "/manufacturer/sellers", "/manufacturer/leads", "/manufacturer/support",
    "/admin/dashboard", "/admin/analytics", "/admin/manufacturers", "/admin/companies", "/admin/products", "/admin/categories", "/admin/banners", "/admin/sellers", "/admin/customers", "/admin/support", "/admin/support/tickets", "/admin/seller-authorizations",
    "/support", "/support/dashboard", "/support/tickets", "/support/tickets/my", "/support/tickets/unassigned", "/support/tickets/high-priority", "/support/tickets/resolved", "/support/customers", "/support/sellers", "/support/quotations", "/support/conversations", "/support/follow-ups", "/support/notifications", "/support/profile",
  ];
  for (const route of routes) {
    for (const suffix of ["", "/"]) {
      const response = await fetch(`${origin}${route}${suffix}?smoke=1`, { headers: { accept: "text/html" } });
      assert.equal(response.status, 200, `${route}${suffix} status`);
      assert.match(response.headers.get("content-type") || "", /text\/html/i, `${route}${suffix} content type`);
      assert.match(await response.text(), /<div[^>]+id=["']root["']/i, `${route}${suffix} root element`);
    }
  }
});

test("index references existing JavaScript and CSS with correct MIME types and no-cache policy", async () => {
  const html = await fs.readFile(path.join(publicDir, "index.html"), "utf8");
  const references = [...html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css))(?:\?[^"']*)?["']/g)].map((match) => match[1]);
  assert.ok(references.some((asset) => asset.endsWith(".js")), "index should reference a JS entry");
  assert.ok(references.some((asset) => asset.endsWith(".css")), "index should reference a CSS entry");
  const page = await fetch(`${origin}/`);
  assert.match(page.headers.get("cache-control") || "", /no-cache/);
  for (const asset of references) {
    const response = await fetch(new URL(asset, origin));
    assert.equal(response.status, 200, asset);
    assert.match(response.headers.get("content-type") || "", asset.endsWith(".css") ? /text\/css/i : /javascript/i, asset);
  }
  const generatedAssets = (await fs.readdir(path.join(publicDir, "assets"))).filter((name) => /\.(?:js|css)$/i.test(name));
  assert.ok(generatedAssets.length > 30, "built page and lazy chunks should exist");
  for (const name of generatedAssets) {
    const response = await fetch(`${origin}/assets/${encodeURIComponent(name)}`);
    assert.equal(response.status, 200, name);
    assert.match(response.headers.get("content-type") || "", name.endsWith(".css") ? /text\/css/i : /javascript/i, name);
  }
});

test("startup migration sources contain no destructive table or user-data cleanup", async () => {
  const migrationRoot = path.resolve(__dirname, "../database");
  const files = [path.join(migrationRoot, "schema.sql"), path.join(__dirname, "../src/config/migrate.js")];
  for (const name of await fs.readdir(path.join(migrationRoot, "migrations"))) {
    if (name.endsWith(".sql")) files.push(path.join(migrationRoot, "migrations", name));
  }
  for (const file of files) {
    const source = await fs.readFile(file, "utf8");
    assert.doesNotMatch(source, /\bDROP\s+(?:TABLE|COLUMN)\b|\bTRUNCATE\b/i, path.basename(file));
    if (file.endsWith("migrate.js")) assert.doesNotMatch(source, /\bDELETE\s+FROM\b/i, path.basename(file));
  }
});

test("missing assets return a real JSON 404, not the SPA document", async () => {
  for (const file of ["/assets/does-not-exist.js", "/assets/does-not-exist.css", "/favicon.ico", "/robots.txt", "/assests/does-not-exist.png"]) {
    const response = await fetch(`${origin}${file}`, { headers: { accept: "text/html" } });
    assert.equal(response.status, 404, file);
    assert.match(response.headers.get("content-type") || "", /application\/json/i, file);
    assert.equal((await response.json()).code, "NOT_FOUND", file);
  }
  for (const file of ["/assests/mb.png", "/assests/mb-small.png"]) {
    const response = await fetch(`${origin}${file}`);
    assert.equal(response.status, 200, file);
    assert.match(response.headers.get("content-type") || "", /image\/png/i, file);
  }
});

test("unmatched API paths return JSON 404 with or without an access cookie", async () => {
  for (const cookie of ["", "accessToken=invalid-token"]) {
    for (const route of [
      "/api/does-not-exist", "/api/admin/does-not-exist", "/api/support/does-not-exist",
      "/api/seller/products/1/unknown", "/api/seller/settings/does-not-exist",
      "/api/customer/settings/does-not-exist", "/api/customer/wishlist/does-not-exist/extra",
      "/api/brand-authorizations/does-not-exist", "/api/seller/notifications/does-not-exist/extra",
      "/api/manufacturer/notifications/does-not-exist/extra", "/api/support-tickets/does-not-exist/extra",
    ]) {
      const response = await fetch(`${origin}${route}`, { headers: cookie ? { cookie } : {} });
      assert.equal(response.status, 404, route);
      assert.match(response.headers.get("content-type") || "", /application\/json/i, route);
      assert.equal((await response.json()).code, "NOT_FOUND", route);
    }
  }
  const knownProtected = await fetch(`${origin}/api/seller/products`);
  assert.equal(knownProtected.status, 401, "matched protected endpoints must remain authenticated");
});

test("CORS permits configured origin, omits disallowed origin, and HEAD works", async () => {
  const allowed = await fetch(`${origin}/api/health`, { headers: { origin: "http://allowed.example.test" } });
  assert.equal(allowed.headers.get("access-control-allow-origin"), "http://allowed.example.test");
  assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
  const blocked = await fetch(`${origin}/api/health`, { headers: { origin: "http://blocked.example.test" } });
  assert.equal(blocked.headers.get("access-control-allow-origin"), null);
  const preflight = await fetch(`${origin}/api/auth/login`, { method: "OPTIONS", headers: { origin: "http://allowed.example.test", "access-control-request-method": "POST" } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "http://allowed.example.test");
  const head = await fetch(`${origin}/seller/products`, { method: "HEAD", headers: { accept: "text/html" } });
  assert.equal(head.status, 200);
  assert.match(head.headers.get("content-type") || "", /text\/html/i);
});

test("missing DB configuration starts a diagnostic process that answers JSON 503", async () => {
  const portProbe = net.createServer();
  await new Promise((resolve) => portProbe.listen(0, "127.0.0.1", resolve));
  const port = portProbe.address().port;
  await new Promise((resolve) => portProbe.close(resolve));
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), "mbstore-startup-smoke-"));
  const env = { ...process.env, PORT: String(port), NODE_ENV: "production" };
  for (const name of ["DATABASE_URL", "DB_HOST", "DB_PORT", "DB_USER", "DB_PASSWORD", "DB_NAME"]) delete env[name];
  const child = spawn(process.execPath, [path.resolve(__dirname, "../index.js")], { cwd, env, stdio: "ignore" });
  try {
    const deadline = Date.now() + 8000;
    let response;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) break;
      try { response = await fetch(`http://127.0.0.1:${port}/api/health`); break; }
      catch { await new Promise((resolve) => setTimeout(resolve, 100)); }
    }
    assert.ok(response, "diagnostic server should begin listening");
    assert.equal(response.status, 503);
    assert.match(response.headers.get("content-type") || "", /application\/json/i);
    assert.equal((await response.json()).code, "startup_failed");
  } finally {
    child.kill();
    await new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.once("exit", resolve);
    });
    await fs.rm(cwd, { recursive: true, force: true });
  }
});
