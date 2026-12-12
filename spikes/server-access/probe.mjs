import { chromium } from "playwright";
import { execFile } from "node:child_process";
import http from "node:http";
import https from "node:https";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const spikeRoot = path.dirname(fileURLToPath(import.meta.url));
const lifecycleMode = process.argv.includes("--lifecycle");
const resultsPath = path.join(spikeRoot, lifecycleMode ? "lifecycle-results.json" : "results.json");
const token = "spike-token";
const commandOrigins = ["http://127.0.0.1/*", "http://localhost/*"];

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitUntil(deadlineMs) {
  const remainingMs = deadlineMs - Date.now();
  if (remainingMs > 0) await delay(remainingMs);
}

function makeWav({ sampleRate, frequency, seconds = null, exactBytes = null }) {
  const dataBytes = exactBytes === null
    ? Math.floor(seconds * sampleRate) * 2
    : exactBytes - 44;
  if (dataBytes <= 0 || dataBytes % 2 !== 0) throw new Error("invalid wav data size");
  const buffer = Buffer.alloc(44 + dataBytes);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataBytes, 40);
  const samples = dataBytes / 2;
  for (let i = 0; i < samples; i += 1) {
    const t = i / sampleRate;
    const envelope = Math.min(1, i / 400, (samples - i) / 400);
    const sample = Math.sin(2 * Math.PI * frequency * t) * 0.28 * envelope;
    buffer.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }
  return { buffer, durationS: dataBytes / 2 / sampleRate, sampleRate };
}

function percentile(values, p) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

function stats(values) {
  const clean = values.filter((value) => Number.isFinite(value));
  if (clean.length === 0) return { n: 0, p50: null, p95: null, min: null, max: null };
  return {
    n: clean.length,
    p50: percentile(clean, 50),
    p95: percentile(clean, 95),
    min: Math.min(...clean),
    max: Math.max(...clean),
  };
}

function classifyAuthorization(value) {
  if (!value) return "absent";
  return value === `Bearer ${token}` ? "valid" : "invalid";
}

function makeFixtureServer() {
  const requests = [];
  const jobs = new Map();
  const startedAt = performance.now();
  const clip = makeWav({ sampleRate: 44100, frequency: 440, exactBytes: 200000 });
  const background = makeWav({ sampleRate: 8000, frequency: 220, seconds: 30 });
  let jobCounter = 0;

  function corsHeaders(origin) {
    if (!origin || !origin.startsWith("chrome-extension://")) return {};
    return {
      "access-control-allow-origin": origin,
      "access-control-expose-headers": "X-Duration-S, Retry-After",
      vary: "Origin",
    };
  }

  function writeJson(req, res, entry, status, body, extraHeaders = {}) {
    const headers = {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...corsHeaders(req.headers.origin),
      ...extraHeaders,
    };
    res.writeHead(status, headers);
    res.end(JSON.stringify(body));
    entry.status = status;
    entry.responseBody = body;
  }

  function writeMedia(req, res, entry, media) {
    const headers = {
      "content-type": "audio/wav",
      "content-length": media.buffer.byteLength,
      "cache-control": "no-store",
      "x-duration-s": media.durationS.toFixed(3),
      ...corsHeaders(req.headers.origin),
    };
    res.writeHead(200, headers);
    res.end(media.buffer);
    entry.status = 200;
    entry.responseBytes = media.buffer.byteLength;
  }

  async function handle(req, res) {
    const url = new URL(req.url, "http://127.0.0.1");
    const entry = {
      seq: requests.length + 1,
      tMs: Math.round((performance.now() - startedAt) * 1000) / 1000,
      method: req.method,
      target: url.pathname + url.search,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams.entries()),
      host: req.headers.host ?? null,
      origin: req.headers.origin ?? null,
      secFetchSite: req.headers["sec-fetch-site"] ?? null,
      secFetchMode: req.headers["sec-fetch-mode"] ?? null,
      secFetchDest: req.headers["sec-fetch-dest"] ?? null,
      accessControlRequestMethod: req.headers["access-control-request-method"] ?? null,
      accessControlRequestHeaders: req.headers["access-control-request-headers"] ?? null,
      authorization: classifyAuthorization(req.headers.authorization),
      contentType: req.headers["content-type"] ?? null,
    };
    requests.push(entry);

    let requestBytes = 0;
    req.on("data", (chunk) => {
      requestBytes += chunk.byteLength;
    });
    await new Promise((resolve) => req.on("end", resolve));
    entry.requestBytes = requestBytes;

    const origin = req.headers.origin ?? null;
    if (origin && !origin.startsWith("chrome-extension://")) {
      res.writeHead(403, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(JSON.stringify({ error: "origin_not_allowed" }));
      entry.status = 403;
      return;
    }

    if (req.method === "OPTIONS") {
      const headers = {
        "cache-control": "no-store",
        ...corsHeaders(origin),
      };
      if (origin && origin.startsWith("chrome-extension://")) {
        headers["access-control-allow-headers"] = "authorization, content-type";
        headers["access-control-allow-methods"] = "GET,POST,PUT,DELETE,OPTIONS";
        headers["access-control-max-age"] = "7200";
      }
      res.writeHead(origin && !origin.startsWith("chrome-extension://") ? 403 : 204, headers);
      res.end();
      entry.status = origin && !origin.startsWith("chrome-extension://") ? 403 : 204;
      return;
    }

    const pathname = url.pathname;
    if (req.method === "GET" && pathname === "/v1/health") {
      writeJson(req, res, entry, 200, { state: "ready", version: "spike" });
      return;
    }

    const signedMedia = pathname.startsWith("/v1/signed/");
    const needsAuth = !signedMedia;
    if (needsAuth && entry.authorization !== "valid") {
      writeJson(req, res, entry, 401, { error: "unauthorized" }, { "x-duration-s": "0", "retry-after": "0" });
      return;
    }

    if (pathname === "/v1/probe/ok") {
      writeJson(req, res, entry, 200, { ok: true }, { "x-duration-s": "0.125" });
      return;
    }
    if (pathname === "/v1/probe/ratelimit") {
      writeJson(req, res, entry, 429, { error: "rate_limited" }, { "retry-after": "17", "x-duration-s": "0" });
      return;
    }
    if (pathname === "/v1/probe/error") {
      writeJson(req, res, entry, 500, { error: "fixture_error" }, { "x-duration-s": "0" });
      return;
    }
    if (pathname === "/v1/media/clip" || pathname === "/v1/signed/clip") {
      writeMedia(req, res, entry, clip);
      return;
    }
    if (pathname === "/v1/media/bg" || pathname === "/v1/signed/bg") {
      writeMedia(req, res, entry, background);
      return;
    }
    if (req.method === "POST" && pathname === "/v1/jobs/start") {
      jobCounter += 1;
      const jobId = `job-${jobCounter}`;
      const durationMs = Number(url.searchParams.get("durationMs") ?? "62000");
      jobs.set(jobId, { jobId, startMono: performance.now(), durationMs, iteration: url.searchParams.get("iteration") ?? null });
      writeJson(req, res, entry, 202, { jobId, durationMs, state: "running" });
      return;
    }
    if (req.method === "GET" && pathname === "/v1/jobs/status") {
      const jobId = url.searchParams.get("jobId") ?? "";
      const job = jobs.get(jobId);
      if (!job) {
        writeJson(req, res, entry, 404, { error: "job_not_found" });
        return;
      }
      const elapsedMs = Math.round(performance.now() - job.startMono);
      writeJson(req, res, entry, 200, {
        jobId,
        state: elapsedMs >= job.durationMs ? "complete" : "running",
        elapsedMs,
        durationMs: job.durationMs,
        iteration: job.iteration,
      });
      return;
    }

    writeJson(req, res, entry, 404, { error: "not_found" });
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end(`fixture failure: ${error.message}`);
    });
  });

  return {
    server,
    requests,
    jobs,
    media: { clip, background },
    async listen() {
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      return `http://127.0.0.1:${server.address().port}`;
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

function execFileText(command, args) {
  return new Promise((resolve, reject) => {
    execFile(command, args, (error, stdout, stderr) => {
      if (error) reject(new Error(`${command} failed: ${stderr || error.message}`));
      else resolve(stdout);
    });
  });
}

async function makeYoutubeFixture() {
  const certDir = await fs.mkdtemp(path.join(os.tmpdir(), "dubflow-spike-cert-"));
  const keyPath = path.join(certDir, "key.pem");
  const certPath = path.join(certDir, "cert.pem");
  await execFileText("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    keyPath,
    "-out",
    certPath,
    "-days",
    "1",
    "-subj",
    "/CN=www.youtube.com",
    "-addext",
    "subjectAltName=DNS:www.youtube.com",
  ]);
  const [key, cert] = await Promise.all([fs.readFile(keyPath), fs.readFile(certPath)]);
  const server = https.createServer({ key, cert }, (req, res) => {
    const url = new URL(req.url, "https://www.youtube.com");
    if (url.pathname === "/watch") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end("<!doctype html><html><head><title>server access fixture</title></head><body><main id=\"fixture\">server access fixture</main></body></html>");
      return;
    }
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("not found");
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  return {
    server,
    port,
    certDir,
    url: `https://www.youtube.com:${port}/watch?v=server-access-fixture`,
    hostResolverRule: `MAP www.youtube.com 127.0.0.1:${port}`,
    async close() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

function serviceWorkerSource(serverUrl) {
  return `
const SERVER_URL = ${JSON.stringify(serverUrl)};
const TOKEN = ${JSON.stringify(token)};
const bootId = crypto.randomUUID();
const bootAt = new Date().toISOString();
chrome.storage.local.get({ boots: [] }).then(({ boots }) => {
  boots.push({ bootId, bootAt });
  return chrome.storage.local.set({ boots });
}).catch(() => undefined);

chrome.commands.onCommand.addListener((command) => {
  chrome.storage.local.get({ commandEvents: [] }).then(({ commandEvents }) => {
    commandEvents.push({ command, at: new Date().toISOString(), bootId });
    return chrome.storage.local.set({ commandEvents });
  }).catch(() => undefined);
});

async function fetchJson(path, options = {}) {
  const method = options.method || "GET";
  const authToken = Object.prototype.hasOwnProperty.call(options, "token") ? options.token : TOKEN;
  const label = options.label || "unlabeled";
  const separator = path.includes("?") ? "&" : "?";
  const url = new URL(path + separator + "cb=" + encodeURIComponent(label), SERVER_URL);
  const headers = {};
  if (authToken) headers.authorization = "Bearer " + authToken;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  const started = performance.now();
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await response.text();
    return {
      label,
      method,
      ok: true,
      status: response.status,
      durationMs: Math.round((performance.now() - started) * 1000) / 1000,
      xDurationS: response.headers.get("x-duration-s"),
      retryAfter: response.headers.get("retry-after"),
      body: text.slice(0, 240),
    };
  } catch (error) {
    return {
      label,
      method,
      ok: false,
      status: null,
      durationMs: Math.round((performance.now() - started) * 1000) / 1000,
      xDurationS: null,
      retryAfter: null,
      error: error.name + ": " + error.message,
    };
  }
}

async function probeScenarios(runTag) {
  const scenarios = [
    ["health-get-noauth", "/v1/health", "GET", null, undefined],
    ["ok-get-auth", "/v1/probe/ok", "GET", TOKEN, undefined],
    ["wrong-get-auth", "/v1/probe/ok", "GET", "wrong-token", undefined],
    ["ratelimit-get-auth", "/v1/probe/ratelimit", "GET", TOKEN, undefined],
    ["error-get-auth", "/v1/probe/error", "GET", TOKEN, undefined],
    ["ok-post-json-auth", "/v1/probe/ok", "POST", TOKEN, { probe: true }],
    ["ok-put-json-auth", "/v1/probe/ok", "PUT", TOKEN, { probe: true }],
    ["ok-delete-auth", "/v1/probe/ok", "DELETE", TOKEN, undefined],
  ];
  const out = {};
  for (const [label, path, method, authToken, body] of scenarios) {
    out[label] = await fetchJson(path, { method, token: authToken, body, label: runTag + "-" + label });
  }
  return out;
}

function base64Encode(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 32768) {
    binary += String.fromCharCode.apply(null, bytes.subarray(offset, offset + 32768));
  }
  return btoa(binary);
}

async function mediaBase64(kind, copy) {
  const path = kind === "bg" ? "/v1/media/bg" : "/v1/media/clip";
  const url = new URL(path + "?copy=" + encodeURIComponent(copy), SERVER_URL);
  const start = Date.now();
  const response = await fetch(url, { headers: { authorization: "Bearer " + TOKEN } });
  const buffer = await response.arrayBuffer();
  const fetchedAt = Date.now();
  const base64 = base64Encode(buffer);
  const doneAt = Date.now();
  return {
    status: response.status,
    bytes: buffer.byteLength,
    base64Chars: base64.length,
    base64,
    xDurationS: response.headers.get("x-duration-s"),
    timing: {
      start,
      fetchedAt,
      doneAt,
      fetchMs: fetchedAt - start,
      encodeMs: doneAt - fetchedAt,
      totalBeforeSendMs: doneAt - start,
    },
  };
}

async function startJob(durationMs, iteration) {
  const response = await fetch(new URL("/v1/jobs/start?durationMs=" + durationMs + "&iteration=" + iteration, SERVER_URL), {
    method: "POST",
    headers: { authorization: "Bearer " + TOKEN, "content-type": "application/json" },
    body: JSON.stringify({ iteration }),
  });
  return { status: response.status, body: await response.json(), bootId };
}

async function jobStatus(jobId) {
  const response = await fetch(new URL("/v1/jobs/status?jobId=" + encodeURIComponent(jobId), SERVER_URL), {
    headers: { authorization: "Bearer " + TOKEN },
  });
  return { status: response.status, body: await response.json(), bootId };
}

async function commandState() {
  const [commands, stored] = await Promise.all([
    chrome.commands.getAll(),
    chrome.storage.local.get({ commandEvents: [], boots: [] }),
  ]);
  return { commands, commandEvents: stored.commandEvents, boots: stored.boots, bootId };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const run = async () => {
    if (message.type === "probe") return probeScenarios(message.runTag);
    if (message.type === "mediaBase64") return mediaBase64(message.kind, message.copy);
    if (message.type === "startJob") return startJob(message.durationMs, message.iteration);
    if (message.type === "jobStatus") return jobStatus(message.jobId);
    if (message.type === "commands") return commandState();
    if (message.type === "ping") return { ok: true, bootId };
    throw new Error("unknown service worker message " + message.type);
  };
  run().then(sendResponse, (error) => sendResponse({ ok: false, error: error.name + ": " + error.message }));
  return true;
});
`;
}

function contentScriptSource() {
  return `
let iframeElement = null;
let iframeReadyPromise = null;
let sharedAudioContext = null;

async function fetchJson(path, options = {}) {
  const SERVER_URL = window.__DUBFLOW_SPIKE_SERVER_URL__;
  const TOKEN = window.__DUBFLOW_SPIKE_TOKEN__;
  const method = options.method || "GET";
  const authToken = Object.prototype.hasOwnProperty.call(options, "token") ? options.token : TOKEN;
  const label = options.label || "unlabeled";
  const separator = path.includes("?") ? "&" : "?";
  const url = new URL(path + separator + "cb=" + encodeURIComponent(label), SERVER_URL);
  const headers = {};
  if (authToken) headers.authorization = "Bearer " + authToken;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  const started = performance.now();
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await response.text();
    return {
      label,
      method,
      ok: true,
      status: response.status,
      durationMs: Math.round((performance.now() - started) * 1000) / 1000,
      xDurationS: response.headers.get("x-duration-s"),
      retryAfter: response.headers.get("retry-after"),
      body: text.slice(0, 240),
    };
  } catch (error) {
    return {
      label,
      method,
      ok: false,
      status: null,
      durationMs: Math.round((performance.now() - started) * 1000) / 1000,
      xDurationS: null,
      retryAfter: null,
      error: error.name + ": " + error.message,
    };
  }
}

async function probeScenarios(runTag) {
  const scenarios = [
    ["health-get-noauth", "/v1/health", "GET", null, undefined],
    ["ok-get-auth", "/v1/probe/ok", "GET", window.__DUBFLOW_SPIKE_TOKEN__, undefined],
    ["wrong-get-auth", "/v1/probe/ok", "GET", "wrong-token", undefined],
    ["ratelimit-get-auth", "/v1/probe/ratelimit", "GET", window.__DUBFLOW_SPIKE_TOKEN__, undefined],
    ["error-get-auth", "/v1/probe/error", "GET", window.__DUBFLOW_SPIKE_TOKEN__, undefined],
    ["ok-post-json-auth", "/v1/probe/ok", "POST", window.__DUBFLOW_SPIKE_TOKEN__, { probe: true }],
    ["ok-put-json-auth", "/v1/probe/ok", "PUT", window.__DUBFLOW_SPIKE_TOKEN__, { probe: true }],
    ["ok-delete-auth", "/v1/probe/ok", "DELETE", window.__DUBFLOW_SPIKE_TOKEN__, undefined],
  ];
  const out = {};
  for (const [label, path, method, authToken, body] of scenarios) {
    out[label] = await fetchJson(path, { method, token: authToken, body, label: runTag + "-" + label });
  }
  return out;
}

function ensureIframe() {
  if (iframeElement && iframeReadyPromise) return iframeReadyPromise;
  iframeReadyPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("extension iframe load timeout")), 5000);
    iframeElement = document.createElement("iframe");
    iframeElement.src = chrome.runtime.getURL("iframe.html");
    iframeElement.style.width = "1px";
    iframeElement.style.height = "1px";
    iframeElement.style.position = "fixed";
    iframeElement.style.inset = "0 auto auto 0";
    iframeElement.style.opacity = "0.01";
    iframeElement.addEventListener("load", () => {
      clearTimeout(timer);
      resolve(true);
    }, { once: true });
    (document.body || document.documentElement).appendChild(iframeElement);
  });
  return iframeReadyPromise;
}

function postToIframe(payload, timeoutMs = 20000) {
  return ensureIframe().then(() => new Promise((resolve, reject) => {
    const id = "iframe-" + crypto.randomUUID();
    const timer = setTimeout(() => {
      window.removeEventListener("message", listener);
      reject(new Error("iframe response timeout"));
    }, timeoutMs);
    function listener(event) {
      const data = event.data;
      if (!data || data.source !== "spike-iframe" || data.id !== id) return;
      clearTimeout(timer);
      window.removeEventListener("message", listener);
      resolve(data.result);
    }
    window.addEventListener("message", listener);
    iframeElement.contentWindow.postMessage({ source: "spike-content", id, payload }, "*");
  }));
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function playBytes(bytes) {
  if (!sharedAudioContext) sharedAudioContext = new AudioContext();
  const decodeStart = Date.now();
  const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const audioBuffer = await sharedAudioContext.decodeAudioData(copy);
  const decodedAt = Date.now();
  await Promise.race([sharedAudioContext.resume(), delay(1000)]);
  const resumedAt = Date.now();
  const source = sharedAudioContext.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(sharedAudioContext.destination);
  source.start();
  source.stop(sharedAudioContext.currentTime + 0.2);
  const startedAt = Date.now();
  return {
    decodeMs: decodedAt - decodeStart,
    resumeMs: resumedAt - decodedAt,
    durationS: audioBuffer.duration,
    contextState: sharedAudioContext.state,
    startedAt,
  };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function playPathA(kind, copy) {
  const sendAt = Date.now();
  const media = await chrome.runtime.sendMessage({ type: "mediaBase64", kind, copy });
  const receivedAt = Date.now();
  if (!media || media.status !== 200) throw new Error("service worker media status " + (media && media.status));
  const decodeBase64Start = Date.now();
  const bytes = base64ToBytes(media.base64);
  const base64DecodedAt = Date.now();
  const playback = await playBytes(bytes);
  return {
    path: "A",
    kind,
    copy,
    bytes: media.bytes,
    base64Chars: media.base64Chars,
    xDurationS: media.xDurationS,
    sendAt,
    receivedAt,
    swTiming: media.timing,
    messageAfterEncodeMs: receivedAt - media.timing.doneAt,
    roundTripMessageMs: receivedAt - sendAt,
    base64DecodeMs: base64DecodedAt - decodeBase64Start,
    playback,
    startupMs: playback.startedAt - sendAt,
  };
}

async function handleSpikeMessage(payload) {
  if (payload.type === "ping") return { ok: true };
  if (payload.type === "contentProbe") return probeScenarios(payload.runTag);
  if (payload.type === "swProbe") return chrome.runtime.sendMessage({ type: "probe", runTag: payload.runTag });
  if (payload.type === "iframeProbe") return postToIframe({ type: "probe", runTag: payload.runTag });
  if (payload.type === "startJob") return chrome.runtime.sendMessage({ type: "startJob", durationMs: payload.durationMs, iteration: payload.iteration });
  if (payload.type === "jobStatus") return chrome.runtime.sendMessage({ type: "jobStatus", jobId: payload.jobId });
  if (payload.type === "commands") return chrome.runtime.sendMessage({ type: "commands" });
  if (payload.type === "playA") return playPathA(payload.kind, payload.copy);
  if (payload.type === "playB") return postToIframe({ type: "playB", kind: payload.kind, copy: payload.copy });
  if (payload.type === "playC") return postToIframe({ type: "playC", kind: payload.kind, copy: payload.copy });
  throw new Error("unknown content payload " + payload.type);
}

window.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.source !== "spike-page") return;
  handleSpikeMessage(data.payload).then(
    (result) => window.postMessage({ source: "spike-content", id: data.id, result }, "*"),
    (error) => window.postMessage({ source: "spike-content", id: data.id, result: { error: error.name + ": " + error.message } }, "*"),
  );
});
`;
}

function iframeSource(serverUrl) {
  return `
const SERVER_URL = ${JSON.stringify(serverUrl)};
const TOKEN = ${JSON.stringify(token)};
let sharedAudioContext = null;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(path, options = {}) {
  const method = options.method || "GET";
  const authToken = Object.prototype.hasOwnProperty.call(options, "token") ? options.token : TOKEN;
  const label = options.label || "unlabeled";
  const separator = path.includes("?") ? "&" : "?";
  const url = new URL(path + separator + "cb=" + encodeURIComponent(label), SERVER_URL);
  const headers = {};
  if (authToken) headers.authorization = "Bearer " + authToken;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  const started = performance.now();
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await response.text();
    return {
      label,
      method,
      ok: true,
      status: response.status,
      durationMs: Math.round((performance.now() - started) * 1000) / 1000,
      xDurationS: response.headers.get("x-duration-s"),
      retryAfter: response.headers.get("retry-after"),
      body: text.slice(0, 240),
    };
  } catch (error) {
    return {
      label,
      method,
      ok: false,
      status: null,
      durationMs: Math.round((performance.now() - started) * 1000) / 1000,
      xDurationS: null,
      retryAfter: null,
      error: error.name + ": " + error.message,
    };
  }
}

async function probeScenarios(runTag) {
  const scenarios = [
    ["health-get-noauth", "/v1/health", "GET", null, undefined],
    ["ok-get-auth", "/v1/probe/ok", "GET", TOKEN, undefined],
    ["wrong-get-auth", "/v1/probe/ok", "GET", "wrong-token", undefined],
    ["ratelimit-get-auth", "/v1/probe/ratelimit", "GET", TOKEN, undefined],
    ["error-get-auth", "/v1/probe/error", "GET", TOKEN, undefined],
    ["ok-post-json-auth", "/v1/probe/ok", "POST", TOKEN, { probe: true }],
    ["ok-put-json-auth", "/v1/probe/ok", "PUT", TOKEN, { probe: true }],
    ["ok-delete-auth", "/v1/probe/ok", "DELETE", TOKEN, undefined],
  ];
  const out = {};
  for (const [label, path, method, authToken, body] of scenarios) {
    out[label] = await fetchJson(path, { method, token: authToken, body, label: runTag + "-" + label });
  }
  return out;
}

async function playBuffer(buffer) {
  if (!sharedAudioContext) sharedAudioContext = new AudioContext();
  const decodeStart = Date.now();
  const audioBuffer = await sharedAudioContext.decodeAudioData(buffer.slice(0));
  const decodedAt = Date.now();
  await Promise.race([sharedAudioContext.resume(), delay(1000)]);
  const resumedAt = Date.now();
  const source = sharedAudioContext.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(sharedAudioContext.destination);
  source.start();
  source.stop(sharedAudioContext.currentTime + 0.2);
  const startedAt = Date.now();
  return {
    decodeMs: decodedAt - decodeStart,
    resumeMs: resumedAt - decodedAt,
    durationS: audioBuffer.duration,
    contextState: sharedAudioContext.state,
    startedAt,
  };
}

async function playPathB(kind, copy) {
  const start = Date.now();
  const path = kind === "bg" ? "/v1/media/bg" : "/v1/media/clip";
  const response = await fetch(new URL(path + "?copy=" + encodeURIComponent(copy), SERVER_URL), {
    headers: { authorization: "Bearer " + TOKEN },
  });
  const buffer = await response.arrayBuffer();
  const fetchedAt = Date.now();
  if (response.status !== 200) throw new Error("iframe media status " + response.status);
  const playback = await playBuffer(buffer);
  return {
    path: "B",
    kind,
    copy,
    bytes: buffer.byteLength,
    xDurationS: response.headers.get("x-duration-s"),
    start,
    fetchedAt,
    fetchMs: fetchedAt - start,
    playback,
    startupMs: playback.startedAt - start,
  };
}

async function playPathC(kind, copy) {
  const start = Date.now();
  const path = kind === "bg" ? "/v1/signed/bg" : "/v1/signed/clip";
  const audio = new Audio();
  audio.preload = "auto";
  audio.src = new URL(path + "?copy=" + encodeURIComponent(copy) + "&exp=0&sig=fixture", SERVER_URL).toString();
  const canplayAt = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("audio canplay timeout")), 5000);
    audio.addEventListener("canplay", () => {
      clearTimeout(timer);
      resolve(Date.now());
    }, { once: true });
    audio.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error("audio element error"));
    }, { once: true });
  });
  const playCallAt = Date.now();
  await audio.play();
  const playingAt = Date.now();
  setTimeout(() => {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }, 250);
  return {
    path: "C",
    kind,
    copy,
    start,
    canplayAt,
    playCallAt,
    playingAt,
    toCanplayMs: canplayAt - start,
    playPromiseMs: playingAt - playCallAt,
    startupMs: playingAt - start,
    durationS: audio.duration,
  };
}

window.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.source !== "spike-content") return;
  const run = async () => {
    const payload = data.payload;
    if (payload.type === "probe") return probeScenarios(payload.runTag);
    if (payload.type === "playB") return playPathB(payload.kind, payload.copy);
    if (payload.type === "playC") return playPathC(payload.kind, payload.copy);
    throw new Error("unknown iframe payload " + payload.type);
  };
  run().then(
    (result) => window.parent.postMessage({ source: "spike-iframe", id: data.id, result }, "*"),
    (error) => window.parent.postMessage({ source: "spike-iframe", id: data.id, result: { error: error.name + ": " + error.message } }, "*"),
  );
});
`;
}

async function writeExtension(extensionDir, variant, serverUrl) {
  await fs.mkdir(extensionDir, { recursive: true });
  const manifest = {
    manifest_version: 3,
    name: `DubFlow server access spike ${variant}`,
    version: "0.1.0",
    permissions: ["storage"],
    background: { service_worker: "sw.js" },
    content_scripts: [
      {
        matches: ["https://www.youtube.com/*"],
        js: ["content.js"],
        run_at: "document_idle",
      },
    ],
    web_accessible_resources: [
      {
        resources: ["iframe.html", "iframe.js"],
        matches: ["https://www.youtube.com/*"],
      },
    ],
    commands: {
      "toggle-dubflow": {
        suggested_key: { default: "Ctrl+Shift+Y", mac: "Command+Shift+Y" },
        description: "Toggle DubFlow spike command",
      },
    },
  };
  if (variant === "host-loopback") manifest.host_permissions = commandOrigins;
  if (variant === "optional-granted" || variant === "optional-ungranted") manifest.optional_host_permissions = commandOrigins;

  const content = `(function(){\nwindow.__DUBFLOW_SPIKE_SERVER_URL__ = ${JSON.stringify(serverUrl)};\nwindow.__DUBFLOW_SPIKE_TOKEN__ = ${JSON.stringify(token)};\n${contentScriptSource()}\n})();\n`;
  const files = {
    "manifest.json": JSON.stringify(manifest, null, 2),
    "sw.js": serviceWorkerSource(serverUrl),
    "content.js": content,
    "iframe.html": "<!doctype html><html><body><script src=\"iframe.js\"></script></body></html>\n",
    "iframe.js": iframeSource(serverUrl),
    "grant.html": "<!doctype html><html><body><button id=\"grant\" type=\"button\">grant</button><script src=\"grant.js\"></script></body></html>\n",
    "grant.js": `document.getElementById("grant").addEventListener("click", () => {\n  document.body.dataset.requestState = "pending";\n  chrome.permissions.request({ origins: ${JSON.stringify(commandOrigins)} }).then((granted) => {\n    document.body.dataset.requestState = granted ? "granted" : "denied";\n  }, (error) => {\n    document.body.dataset.requestState = "error:" + error.message;\n  });\n});\n`,
  };
  await Promise.all(Object.entries(files).map(([name, content]) => fs.writeFile(path.join(extensionDir, name), content)));
  return manifest;
}

async function waitForExtensionServiceWorker(context, timeoutMs = 10000) {
  const existing = context.serviceWorkers().find((worker) => worker.url().startsWith("chrome-extension://"));
  if (existing) return existing;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      context.off("serviceworker", onServiceWorker);
      reject(new Error("không thấy service worker của extension"));
    }, timeoutMs);
    function onServiceWorker(worker) {
      if (!worker.url().startsWith("chrome-extension://")) return;
      clearTimeout(timer);
      context.off("serviceworker", onServiceWorker);
      resolve(worker);
    }
    context.on("serviceworker", onServiceWorker);
  });
}

async function launchSpikeExtension(variant, serverUrl, youtubeFixture) {
  const extensionDir = await fs.mkdtemp(path.join(os.tmpdir(), `dubflow-server-access-${variant}-`));
  const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), `dubflow-server-access-profile-${variant}-`));
  const manifest = await writeExtension(extensionDir, variant, serverUrl);
  const context = await chromium.launchPersistentContext(profileDir, {
    channel: "chromium",
    headless: true,
    ignoreHTTPSErrors: true,
    viewport: { width: 1280, height: 800 },
    args: [
      `--disable-extensions-except=${extensionDir}`,
      `--load-extension=${extensionDir}`,
      "--disable-component-extensions-with-background-pages",
      "--no-first-run",
      "--no-default-browser-check",
      "--autoplay-policy=no-user-gesture-required",
      `--host-resolver-rules=${youtubeFixture.hostResolverRule}`,
    ],
  });
  const worker = await waitForExtensionServiceWorker(context);
  const extensionId = new URL(worker.url()).host;
  return { context, worker, extensionId, extensionDir, profileDir, manifest };
}

async function openFixturePage(context, fixtureUrl) {
  const page = await context.newPage();
  page.fixtureConsoleMessages = [];
  page.fixtureFailedRequests = [];
  page.on("console", (message) => {
    page.fixtureConsoleMessages.push({ type: message.type(), text: message.text() });
  });
  page.on("requestfailed", (request) => {
    page.fixtureFailedRequests.push({
      url: request.url(),
      method: request.method(),
      resourceType: request.resourceType(),
      errorText: request.failure()?.errorText ?? null,
    });
  });
  await page.goto(fixtureUrl, { waitUntil: "domcontentloaded", timeout: 15000 });
  await page.evaluate(() => {
    window.spikeRequest = (payload, timeoutMs = 20000) => new Promise((resolve, reject) => {
      const id = "page-" + crypto.randomUUID();
      const timer = setTimeout(() => {
        window.removeEventListener("message", listener);
        reject(new Error("content script response timeout"));
      }, timeoutMs);
      function listener(event) {
        const data = event.data;
        if (!data || data.source !== "spike-content" || data.id !== id) return;
        clearTimeout(timer);
        window.removeEventListener("message", listener);
        resolve(data.result);
      }
      window.addEventListener("message", listener);
      window.postMessage({ source: "spike-page", id, payload }, "*");
    });
  });
  const pong = await page.evaluate(() => window.spikeRequest({ type: "ping" }));
  if (!pong?.ok) throw new Error("content script bridge không sẵn sàng");
  return page;
}

async function runPageProbe(page, serverUrl, runTag) {
  return page.evaluate(async ({ serverUrl, token, runTag }) => {
    async function fetchJson(path, options = {}) {
      const method = options.method || "GET";
      const authToken = Object.prototype.hasOwnProperty.call(options, "token") ? options.token : token;
      const label = options.label || "unlabeled";
      const separator = path.includes("?") ? "&" : "?";
      const url = new URL(path + separator + "cb=" + encodeURIComponent(label), serverUrl);
      const headers = {};
      if (authToken) headers.authorization = "Bearer " + authToken;
      if (options.body !== undefined) headers["content-type"] = "application/json";
      const started = performance.now();
      try {
        const response = await fetch(url, {
          method,
          headers,
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
        });
        const text = await response.text();
        return {
          label,
          method,
          ok: true,
          status: response.status,
          durationMs: Math.round((performance.now() - started) * 1000) / 1000,
          xDurationS: response.headers.get("x-duration-s"),
          retryAfter: response.headers.get("retry-after"),
          body: text.slice(0, 240),
        };
      } catch (error) {
        return {
          label,
          method,
          ok: false,
          status: null,
          durationMs: Math.round((performance.now() - started) * 1000) / 1000,
          xDurationS: null,
          retryAfter: null,
          error: error.name + ": " + error.message,
        };
      }
    }
    const scenarios = [
      ["health-get-noauth", "/v1/health", "GET", null, undefined],
      ["ok-get-auth", "/v1/probe/ok", "GET", token, undefined],
      ["wrong-get-auth", "/v1/probe/ok", "GET", "wrong-token", undefined],
      ["ratelimit-get-auth", "/v1/probe/ratelimit", "GET", token, undefined],
      ["error-get-auth", "/v1/probe/error", "GET", token, undefined],
      ["ok-post-json-auth", "/v1/probe/ok", "POST", token, { probe: true }],
      ["ok-put-json-auth", "/v1/probe/ok", "PUT", token, { probe: true }],
      ["ok-delete-auth", "/v1/probe/ok", "DELETE", token, undefined],
    ];
    const out = {};
    for (const [label, path, method, authToken, body] of scenarios) {
      out[label] = await fetchJson(path, { method, token: authToken, body, label: runTag + "-" + label });
    }
    return out;
  }, { serverUrl, token, runTag });
}

async function tryGrantOptionalPermissions(context, extensionId) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/grant.html`, { waitUntil: "domcontentloaded" });
  await page.click("#grant");
  const started = Date.now();
  let contains = false;
  let requestState = "unknown";
  while (Date.now() - started < 5000) {
    contains = await page.evaluate((origins) => chrome.permissions.contains({ origins }), commandOrigins).catch(() => false);
    requestState = await page.evaluate(() => document.body.dataset.requestState || "missing").catch(() => "evaluate-error");
    if (contains) break;
    await delay(250);
  }
  await page.close();
  return { granted: contains, requestState };
}

async function runMatrixVariant(fixture, variant) {
  const environment = await launchSpikeExtension(variant, fixture.url, fixture.youtubeFixture);
  const startedSeq = fixture.requests.length;
  const grant = variant === "optional-granted"
    ? await tryGrantOptionalPermissions(environment.context, environment.extensionId)
    : null;
  const page = await openFixturePage(environment.context, fixture.youtubeFixture.url);
  const browser = environment.context.browser();
  const browserVersion = browser ? browser.version() : null;
  const runBase = `${variant}`;
  const matrix = {};
  matrix.service_worker = await environment.worker.evaluate((runTag) => probeScenarios(runTag), `${runBase}-sw`);
  matrix.content_script = await page.evaluate((runTag) => window.spikeRequest({ type: "contentProbe", runTag }), `${runBase}-content`);
  matrix.iframe = await page.evaluate((runTag) => window.spikeRequest({ type: "iframeProbe", runTag }), `${runBase}-iframe`);
  matrix.page = await runPageProbe(page, fixture.url, `${runBase}-page`);
  const commands = await page.evaluate(() => window.spikeRequest({ type: "commands" }));
  const pressResult = await measureShortcutPress(page);
  const endSeq = fixture.requests.length;
  const result = {
    variant,
    extensionId: environment.extensionId,
    browserVersion,
    grant,
    matrix,
    commands,
    pressResult,
    consoleMessages: page.fixtureConsoleMessages,
    failedRequests: page.fixtureFailedRequests,
    requestRange: [startedSeq + 1, endSeq],
  };
  await environment.context.close();
  return result;
}

async function measureShortcutPress(page) {
  const before = await page.evaluate(() => window.spikeRequest({ type: "commands" }));
  await page.bringToFront();
  await page.keyboard.down("Control");
  await page.keyboard.down("Shift");
  await page.keyboard.press("Y");
  await page.keyboard.up("Shift");
  await page.keyboard.up("Control");
  await delay(1000);
  const after = await page.evaluate(() => window.spikeRequest({ type: "commands" }));
  return {
    beforeCount: before?.commandEvents?.length ?? null,
    afterCount: after?.commandEvents?.length ?? null,
    delta: (after?.commandEvents?.length ?? 0) - (before?.commandEvents?.length ?? 0),
    commands: after?.commands ?? [],
  };
}

async function runPlayback(fixture) {
  const environment = await launchSpikeExtension("none", fixture.url, fixture.youtubeFixture);
  const page = await openFixturePage(environment.context, fixture.youtubeFixture.url);
  const measurements = [];
  for (let iteration = 0; iteration < 5; iteration += 1) {
    for (const kind of ["clip", "bg"]) {
      for (const pathName of ["A", "B", "C"]) {
        const copy = `i${iteration}-${kind}-${pathName}`;
        const type = pathName === "A" ? "playA" : pathName === "B" ? "playB" : "playC";
        const result = await page.evaluate(({ type, kind, copy }) => window.spikeRequest({ type, kind, copy }, 30000), { type, kind, copy });
        measurements.push({ iteration, kind, path: pathName, copy, result });
      }
    }
  }
  await environment.context.close();
  return { measurements, extensionId: environment.extensionId };
}

function summarizeTargetsResponse(response, extensionId) {
  const targetInfos = Array.isArray(response?.targetInfos) ? response.targetInfos : [];
  return {
    targetCount: targetInfos.length,
    extensionServiceWorkers: targetInfos
      .filter((info) => info.type === "service_worker" && info.url?.startsWith(`chrome-extension://${extensionId}/`))
      .map((info) => ({
        targetId: info.targetId ?? null,
        type: info.type ?? null,
        url: info.url ?? null,
        attached: info.attached === true,
      })),
  };
}

async function forceStopServiceWorkers(context, extensionId) {
  const browser = context.browser();
  if (!browser) return { attempted: false, error: "browser object missing" };
  let session = null;
  try {
    session = await browser.newBrowserCDPSession();
    const readTargets = async () => {
      const response = await session.send("Target.getTargets");
      return { method: "Target.getTargets", response: summarizeTargetsResponse(response, extensionId) };
    };
    const before = await readTargets();
    const target = before.response.extensionServiceWorkers[0] ?? null;
    if (!target) {
      await session.detach();
      return { attempted: true, found: false, cdp: { before } };
    }
    const closeResponse = await session.send("Target.closeTarget", { targetId: target.targetId });
    const afterPolls = [];
    const startedAt = Date.now();
    let targetGoneAfterClose = false;
    while (Date.now() - startedAt < 5000) {
      const elapsedMs = Date.now() - startedAt;
      const after = await readTargets();
      afterPolls.push({ elapsedMs, ...after });
      if (!after.response.extensionServiceWorkers.some((info) => info.targetId === target.targetId)) {
        targetGoneAfterClose = true;
        break;
      }
      await delay(250);
    }
    await session.detach();
    return {
      attempted: true,
      found: true,
      targetId: target.targetId,
      targetGoneAfterClose,
      cdp: {
        before,
        close: {
          method: "Target.closeTarget",
          params: { targetId: target.targetId },
          response: closeResponse,
        },
        afterPolls,
      },
    };
  } catch (error) {
    if (session) await session.detach().catch(() => undefined);
    return { attempted: true, error: error.message };
  }
}

async function runLifecycle(fixture) {
  const environment = await launchSpikeExtension("none", fixture.url, fixture.youtubeFixture);
  const browser = environment.context.browser();
  const browserVersion = browser ? browser.version() : null;
  const page = await openFixturePage(environment.context, fixture.youtubeFixture.url);
  const iterations = [];
  const jobDurationMs = 62000;
  const forcedStopAfterMs = 35000;
  const finalPollAfterMs = 63500;
  try {
    for (let iteration = 0; iteration < 3; iteration += 1) {
      const start = await page.evaluate((iteration) => window.spikeRequest({ type: "startJob", durationMs: 62000, iteration }), iteration);
      const jobId = start?.body?.jobId;
      const startedAt = Date.now();
      await waitUntil(startedAt + forcedStopAfterMs);
      const forcedStop = await forceStopServiceWorkers(environment.context, environment.extensionId);
      const earlyStatus = await page.evaluate((jobId) => window.spikeRequest({ type: "jobStatus", jobId }, 20000), jobId);
      const earlyPollElapsedMs = Date.now() - startedAt;
      await waitUntil(startedAt + finalPollAfterMs);
      const firstFinalStatus = await page.evaluate((jobId) => window.spikeRequest({ type: "jobStatus", jobId }, 20000), jobId);
      let status = firstFinalStatus;
      const statusStartedAt = Date.now();
      while (status?.body?.state !== "complete" && Date.now() - statusStartedAt < 8000) {
        await delay(500);
        status = await page.evaluate((jobId) => window.spikeRequest({ type: "jobStatus", jobId }, 20000), jobId);
      }
      const elapsedToCompletePollMs = Date.now() - startedAt;
      const storageState = await page.evaluate(() => window.spikeRequest({ type: "commands" }));
      iterations.push({
        iteration,
        jobId,
        jobDurationMs,
        forcedStopAfterMs,
        finalPollAfterMs,
        start,
        forcedStop,
        earlyPollElapsedMs,
        elapsedToCompletePollMs,
        bootAtStart: start?.bootId ?? null,
        bootAtEarlyStatus: earlyStatus?.bootId ?? null,
        bootAtFinalStatus: status?.bootId ?? null,
        bootChangedAtEarly: Boolean(start?.bootId && earlyStatus?.bootId && start.bootId !== earlyStatus.bootId),
        bootAtStatus: status?.bootId ?? null,
        bootChanged: Boolean(start?.bootId && status?.bootId && start.bootId !== status.bootId),
        earlyStatus,
        firstFinalStatus,
        finalStatus: status,
        boots: storageState?.boots ?? [],
      });
    }
  } finally {
    await environment.context.close();
  }
  return { iterations, extensionId: environment.extensionId, browserVersion };
}

function summarizeMatrix(matrixResults, requests) {
  const rows = [];
  for (const variantResult of matrixResults) {
    for (const [contextName, scenarios] of Object.entries(variantResult.matrix)) {
      for (const [scenario, result] of Object.entries(scenarios)) {
        const cb = `${variantResult.variant}-${contextName === "service_worker" ? "sw" : contextName === "content_script" ? "content" : contextName === "iframe" ? "iframe" : "page"}-${scenario}`;
        const related = requests.filter((request) => request.query.cb === cb);
        const actual = related.find((request) => request.method !== "OPTIONS") ?? null;
        rows.push({
          variant: variantResult.variant,
          context: contextName,
          scenario,
          method: result.method,
          clientStatus: result.status,
          clientOk: result.ok,
          error: result.error ?? null,
          xDurationS: result.xDurationS ?? null,
          retryAfter: result.retryAfter ?? null,
          preflightCount: related.filter((request) => request.method === "OPTIONS").length,
          serverReached: related.length > 0,
          host: actual?.host ?? null,
          preflightHost: related.find((request) => request.method === "OPTIONS")?.host ?? null,
          origin: actual?.origin ?? null,
          secFetchSite: actual?.secFetchSite ?? null,
          authorization: actual?.authorization ?? null,
          accessControlRequestHeaders: related.find((request) => request.method === "OPTIONS")?.accessControlRequestHeaders ?? null,
        });
      }
    }
  }
  return rows;
}

function summarizePlayback(playback, requests) {
  const measurements = playback.measurements.map((measurement) => {
    const result = measurement.result ?? {};
    const related = requests.filter((request) => request.query.copy === measurement.copy);
    const options = related.filter((request) => request.method === "OPTIONS");
    const gets = related.filter((request) => request.method === "GET");
    const firstOptions = options[0] ?? null;
    const firstGet = gets[0] ?? null;
    return {
      iteration: measurement.iteration,
      kind: measurement.kind,
      path: measurement.path,
      copy: measurement.copy,
      error: result.error ?? null,
      bytes: result.bytes ?? null,
      base64Chars: result.base64Chars ?? null,
      startupMs: result.startupMs ?? null,
      fetchMs: result.fetchMs ?? result.swTiming?.fetchMs ?? null,
      encodeMs: result.swTiming?.encodeMs ?? null,
      base64DecodeMs: result.base64DecodeMs ?? null,
      messageAfterEncodeMs: result.messageAfterEncodeMs ?? null,
      audioDecodeMs: result.playback?.decodeMs ?? null,
      contextState: result.playback?.contextState ?? null,
      mediaDurationS: result.playback?.durationS ?? result.durationS ?? null,
      preflightCount: options.length,
      getCount: gets.length,
      preflightGapMs: firstOptions && firstGet ? Math.round((firstGet.tMs - firstOptions.tMs) * 1000) / 1000 : null,
      host: firstGet?.host ?? null,
      origin: firstGet?.origin ?? null,
      secFetchSite: firstGet?.secFetchSite ?? null,
      authorization: firstGet?.authorization ?? null,
    };
  });
  const grouped = {};
  for (const measurement of measurements) {
    const key = `${measurement.path}:${measurement.kind}`;
    grouped[key] ??= [];
    grouped[key].push(measurement);
  }
  const aggregate = {};
  for (const [key, rows] of Object.entries(grouped)) {
    aggregate[key] = {
      startupMs: stats(rows.map((row) => row.startupMs)),
      fetchMs: stats(rows.map((row) => row.fetchMs)),
      encodeMs: stats(rows.map((row) => row.encodeMs)),
      base64DecodeMs: stats(rows.map((row) => row.base64DecodeMs)),
      messageAfterEncodeMs: stats(rows.map((row) => row.messageAfterEncodeMs)),
      audioDecodeMs: stats(rows.map((row) => row.audioDecodeMs)),
      preflightGapMs: stats(rows.map((row) => row.preflightGapMs)),
      errors: rows.filter((row) => row.error).length,
      preflightCounts: [...new Set(rows.map((row) => row.preflightCount))],
      getCounts: [...new Set(rows.map((row) => row.getCount))],
    };
  }
  return { measurements, aggregate };
}

async function mainLifecycle() {
  const fixture = makeFixtureServer();
  fixture.url = await fixture.listen();
  const youtubeFixture = await makeYoutubeFixture();
  fixture.youtubeFixture = youtubeFixture;
  const startedAt = new Date().toISOString();
  const monotonicStart = Date.now();
  let lifecycle = null;
  try {
    lifecycle = await runLifecycle(fixture);
  } finally {
    await fixture.close();
    await youtubeFixture.close();
  }
  const finishedAt = new Date().toISOString();
  const output = {
    startedAt,
    finishedAt,
    wallClockMs: Date.now() - monotonicStart,
    machine: {
      platform: process.platform,
      arch: process.arch,
      node: process.version,
      cpus: os.cpus().length,
      memoryBytes: os.totalmem(),
    },
    serverUrl: fixture.url,
    youtubeFixtureUrl: youtubeFixture.url,
    youtubeFixturePort: youtubeFixture.port,
    browser: lifecycle.browserVersion,
    experiment: {
      name: "mv3-service-worker-restart-during-server-job",
      requiredIterations: 3,
      jobDurationMs: 62000,
      forcedStopAfterMs: 35000,
      finalPollAfterMs: 63500,
      earlyPollRequirement: "correct jobId, state running before job completion, bootId khác boot lúc start",
      finalRequirement: "correct jobId, state complete sau khi durationMs trôi qua",
      cdpRequirement: "ghi response Target.closeTarget và response Target.getTargets sau close không còn target đó",
      networkBoundary: "server fixture và YouTube fixture đều là loopback; không dùng YouTube thật hay profile thật",
    },
    lifecycle,
    requests: fixture.requests,
  };
  await fs.writeFile(resultsPath, JSON.stringify(output, null, 2));
  console.log(JSON.stringify({
    resultsPath,
    wallClockMs: output.wallClockMs,
    requests: fixture.requests.length,
    lifecycleIterations: lifecycle.iterations.length,
    earlyStates: lifecycle.iterations.map((iteration) => iteration.earlyStatus?.body?.state ?? null),
    finalStates: lifecycle.iterations.map((iteration) => iteration.finalStatus?.body?.state ?? null),
  }, null, 2));
}

async function main() {
  if (lifecycleMode) {
    await mainLifecycle();
    return;
  }
  const fixture = makeFixtureServer();
  fixture.url = await fixture.listen();
  const youtubeFixture = await makeYoutubeFixture();
  fixture.youtubeFixture = youtubeFixture;
  const startedAt = new Date().toISOString();
  const monotonicStart = Date.now();
  const machine = {
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    cpus: os.cpus().length,
    memoryBytes: os.totalmem(),
    hostname: os.hostname(),
  };

  const matrixAndPlaybackPromise = (async () => {
    const variants = ["none", "host-loopback", "optional-ungranted", "optional-granted"];
    const matrixResults = [];
    for (const variant of variants) {
      matrixResults.push(await runMatrixVariant(fixture, variant));
    }
    const playback = await runPlayback(fixture);
    return { matrixResults, playback };
  })();
  const lifecyclePromise = runLifecycle(fixture);

  const [{ matrixResults, playback }, lifecycle] = await Promise.all([matrixAndPlaybackPromise, lifecyclePromise]);
  await fixture.close();
  await youtubeFixture.close();
  const finishedAt = new Date().toISOString();
  const matrixSummary = summarizeMatrix(matrixResults, fixture.requests);
  const playbackSummary = summarizePlayback(playback, fixture.requests);
  const output = {
    startedAt,
    finishedAt,
    wallClockMs: Date.now() - monotonicStart,
    machine,
    serverUrl: fixture.url,
    youtubeFixtureUrl: youtubeFixture.url,
    youtubeFixturePort: youtubeFixture.port,
    browser: matrixResults[0]?.browserVersion ?? null,
    fixture: {
      clipBytes: fixture.media.clip.buffer.byteLength,
      clipDurationS: fixture.media.clip.durationS,
      clipSampleRate: fixture.media.clip.sampleRate,
      backgroundBytes: fixture.media.background.buffer.byteLength,
      backgroundDurationS: fixture.media.background.durationS,
      backgroundSampleRate: fixture.media.background.sampleRate,
      audioCodec: "PCM WAV mono 16-bit",
    },
    matrixResults,
    matrixSummary,
    playback,
    playbackSummary,
    lifecycle,
    requests: fixture.requests,
  };
  await fs.writeFile(resultsPath, JSON.stringify(output, null, 2));
  console.log(JSON.stringify({
    resultsPath,
    wallClockMs: output.wallClockMs,
    requests: fixture.requests.length,
    matrixRows: matrixSummary.length,
    playbackMeasurements: playbackSummary.measurements.length,
    lifecycleIterations: lifecycle.iterations.length,
  }, null, 2));
}

main().catch(async (error) => {
  console.error(error);
  process.exitCode = 1;
});
