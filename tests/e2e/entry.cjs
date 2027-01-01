// Start an isolated HTTPS server from the local build. No test hooks in the application.
const assert = require("node:assert/strict");
const { randomUUID, createHash } = require("node:crypto");
const fs = require("node:fs");
const { chromium } = require("playwright");
const { Client } = require("pg");
const db = new URL(process.env.DATABASE_URL);
assert(["localhost", "127.0.0.1"].includes(db.hostname) && /^\/\w+_test$/.test(db.pathname) && !db.search && !db.hash);
const base = "https://127.0.0.1:31601";
const user = randomUUID();
const email = user + "@example.test";
const google = "google-" + email;
Object.assign(process.env, {
  NODE_ENV: "production", MERCHANT_ORIGIN: base, RATE_LIMIT_SALT: randomUUID(),
  MERCHANT_GOOGLE_ID: "", MERCHANT_GOOGLE_SECRET: "", MERCHANT_MAIL_URL: "", MERCHANT_MAIL_KEY: "",
  GEMINI_API_KEY: "", BITESHIP_API_KEY: "",
});

async function run() {
  const { SignJWT, generateKeyPair, exportJWK } = await import("jose");
  const pair = await generateKeyPair("RS256");
  const key = await exportJWK(pair.publicKey);
  let code, authorization;
  global.fetch = async (input, init) => {
    const url = String(input.url ?? input);
    if (url === "https://mail.example.test/send") {
      const message = JSON.parse(init.body);
      assert.equal(message.email, email);
      code = message.token;
      return new Response(null, { status: 202 });
    }
    if (url === "https://www.googleapis.com/oauth2/v3/certs") {
      return Response.json({ keys: [{ ...key, alg: "RS256", kid: "local" }] });
    }
    if (url === "https://oauth2.googleapis.com/token" && authorization) {
      const params = new URLSearchParams(init.body);
      assert.equal(params.get("code"), user);
      assert.equal(createHash("sha256").update(params.get("code_verifier")).digest("base64url"), authorization.get("code_challenge"));
      const token = await new SignJWT({ email: google, email_verified: true, hd: "example.test", nonce: authorization.get("nonce") })
        .setIssuer("https://accounts.google.com").setSubject(user).setAudience("local-client")
        .setProtectedHeader({ alg: "RS256", kid: "local" }).setIssuedAt().setExpirationTime("2m").sign(pair.privateKey);
      authorization = undefined;
      return Response.json({ id_token: token });
    }
    throw Error("Unexpected provider request");
  };
  const client = new Client({ connectionString: db.href });
  await client.connect();
  const app = require("next")({ dev: false, hostname: "127.0.0.1", port: 31601 });
  await app.prepare();
  const server = require("node:https").createServer({
    cert: fs.readFileSync(process.env.QA_CERT), key: fs.readFileSync(process.env.QA_KEY),
  }, app.getRequestHandler());
  await new Promise(resolve => server.listen(31601, "127.0.0.1", resolve));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(12000);
    const button = name => page.getByRole("button", { name, exact: true });
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin === base) return route.continue();
      if (url.origin !== "https://accounts.google.com") return route.abort();
      authorization = url.searchParams;
      assert.equal(authorization.get("code_challenge_method"), "S256");
      const callback = new URL(authorization.get("redirect_uri"));
      assert.equal(callback.origin, base);
      callback.searchParams.set("code", user);
      callback.searchParams.set("state", authorization.get("state"));
      return route.fulfill({ status: 302, headers: { location: callback.href } });
    });
    await page.goto(base + "/workspace");
    await page.getByText(/Akses merchant belum tersedia/).waitFor();
    await button("Cek laporan standar").waitFor();
    assert.equal(await button("Masuk").count(), 0);
    Object.assign(process.env, { MERCHANT_GOOGLE_ID: "local-client", MERCHANT_GOOGLE_SECRET: randomUUID(),
      MERCHANT_MAIL_URL: "https://mail.example.test/send", MERCHANT_MAIL_KEY: randomUUID() });
    await page.reload();
    await button("Daftar dengan email").click();
    await page.getByLabel("Email", { exact: true }).fill(email);
    await button("Kirim kode").click();
    const password = randomUUID();
    await page.getByLabel("Kode verifikasi").fill("0".repeat(64));
    await page.getByLabel("Kata sandi").fill(password);
    await button("Verifikasi email").click();
    await page.getByText(/Kode tidak valid/).waitFor();
    await page.getByLabel("Kode verifikasi").fill(code);
    await button("Verifikasi email").click();
    await page.getByText(/Email terverifikasi/).waitFor();
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Kata sandi").fill(password);
    await button("Masuk").click();
    async function checkAccount(address) {
      await button("Keluar").waitFor();
      const result = await page.request.get(base + "/api/v1/auth");
      assert.equal((await result.json()).email, address);
      assert.equal(await button("Cek laporan standar").count(), 0);
      assert.deepEqual((await (await page.request.get(base + "/api/v1/stores")).json()).stores, []);
      if (process.env.QA_FIRST_STORE) {
        await page.getByLabel("Nama toko").fill("Contoh " + user);
        await button("Buat toko").click();
        await page.getByLabel("File laporan").waitFor();
      }
      await button("Keluar").click();
      await button("Masuk").waitFor();
      assert.equal((await page.request.get(base + "/api/v1/auth")).status(), 401);
    }
    await checkAccount(email);
    await page.goto(base + "/api/v1/auth/google/callback?code=invalid&state=invalid");
    await page.getByText(/Masuk dengan Google gagal/).waitFor();
    await button("Daftar atau masuk dengan Google").click();
    await checkAccount(google);
    console.log("No config, email verification/login, Google PKCE callback, separate tenants, logout OK");
  } finally {
    await browser.close();
    await client.query("DELETE FROM merchant_stores WHERE name=$1", ["Contoh " + user]);
    await client.query("DELETE FROM merchant_users WHERE email IN ($1,$2)", [email, google]);
    await client.end();
    server.close();
    await app.close();
  }
}
run().then(() => process.exit(0), err => { console.error(err); process.exit(1); });
