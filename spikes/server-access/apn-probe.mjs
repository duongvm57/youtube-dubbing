// Negative/positive control cho Local Network Access (Private Network Access).
// Server fixture này cố ý cho phép origin YouTube và khác với fixture chính ở probe.mjs:
// nó mô phỏng một server loopback "hợp tác" để tách riêng hành vi trình duyệt
// khỏi chính sách origin gate. Chỉ dùng cho spike, không phải runtime thật.
import { chromium } from "playwright";
import http from "node:http";
import https from "node:https";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";

const mode = process.argv[2] === "apn" ? "apn" : "no-apn";
const withApnHeader = mode === "apn";

function execFileText(command, args) {
  return new Promise((resolve, reject) => {
    execFile(command, args, (error, stdout, stderr) => {
      if (error) reject(new Error(`${command} failed: ${stderr || error.message}`));
      else resolve(stdout);
    });
  });
}

async function makeSelfSignedCert() {
  const certDir = await fs.mkdtemp(path.join(os.tmpdir(), "dubflow-apn-cert-"));
  const keyPath = path.join(certDir, "key.pem");
  const certPath = path.join(certDir, "cert.pem");
  await execFileText("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes",
    "-keyout", keyPath, "-out", certPath, "-days", "2",
    "-subj", "/CN=www.youtube.com",
    "-addext", "subjectAltName=DNS:www.youtube.com",
  ]);
  return { keyPath, certPath };
}

const requests = [];
const api = http.createServer((req, res) => {
  requests.push({
    method: req.method,
    url: req.url,
    origin: req.headers.origin ?? null,
    secFetchSite: req.headers["sec-fetch-site"] ?? null,
    acrMethod: req.headers["access-control-request-method"] ?? null,
    acrHeaders: req.headers["access-control-request-headers"] ?? null,
    acrPrivateNetwork: req.headers["access-control-request-private-network"] ?? null,
    authorization: req.headers.authorization ? "present" : "absent",
  });
  const headers = { "content-type": "application/json", "cache-control": "no-store" };
  const origin = req.headers.origin ?? "";
  if (origin.startsWith("https://www.youtube.com")) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-headers"] = "authorization, content-type";
    headers["access-control-allow-methods"] = "GET,POST,PUT,DELETE,OPTIONS";
    if (withApnHeader) headers["access-control-allow-private-network"] = "true";
  }
  res.writeHead(req.method === "OPTIONS" ? 204 : 200, headers);
  res.end('{"ok":true}');
});
await new Promise((resolve) => api.listen(0, "127.0.0.1", resolve));
const apiPort = api.address().port;

const { keyPath, certPath } = await makeSelfSignedCert();
const [key, cert] = await Promise.all([fs.readFile(keyPath), fs.readFile(certPath)]);
const youtube = https.createServer({ key, cert }, (req, res) => {
  res.writeHead(200, { "content-type": "text/html" });
  res.end("<!doctype html><body>fixture</body>");
});
await new Promise((resolve) => youtube.listen(0, "127.0.0.1", resolve));
const ytPort = youtube.address().port;

const profile = await fs.mkdtemp(path.join(os.tmpdir(), "dubflow-apn-profile-"));
const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium",
  headless: true,
  ignoreHTTPSErrors: true,
  args: [
    "--no-first-run",
    "--no-default-browser-check",
    `--host-resolver-rules=MAP www.youtube.com 127.0.0.1:${ytPort}`,
  ],
});
const page = await context.newPage();
const consoleMessages = [];
page.on("console", (message) => consoleMessages.push({ type: message.type(), text: message.text() }));
await page.goto(`https://www.youtube.com:${ytPort}/watch?v=apn-fixture`, { waitUntil: "domcontentloaded" });

async function probe(label, headers) {
  return page.evaluate(async ({ label, headers, apiPort }) => {
    try {
      const response = await fetch(`http://127.0.0.1:${apiPort}/v1/probe/ok?cb=${label}`, { headers });
      return { label, status: response.status, ok: true };
    } catch (error) {
      return { label, ok: false, error: error.name + ": " + error.message };
    }
  }, { label, headers, apiPort });
}

const simpleGet = await probe(mode + "-simple-get", {});
const authGet = await probe(mode + "-auth-get", { authorization: "Bearer spike-token" });
await new Promise((resolve) => setTimeout(resolve, 400));

console.log(JSON.stringify({
  mode,
  withApnHeader,
  simpleGet,
  authGet,
  consoleMessages: consoleMessages.filter((m) => m.text.includes("127.0.0.1")),
  requests,
}, null, 2));

await context.close();
youtube.close();
api.close();
