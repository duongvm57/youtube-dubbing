#!/usr/bin/env node
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const binDirectory = path.dirname(fileURLToPath(import.meta.url));
const skillRoot = path.resolve(binDirectory, "..");
const repoRoot = path.resolve(skillRoot, "../../..");
const extensionRoot = path.join(repoRoot, "extension");
const serverRoot = path.join(repoRoot, "server");
const evidenceRoot = path.join(repoRoot, "verify-evidence");
const fixtureVideoId = "dubflow-fixture-10min";
const fixtureUrl = `https://www.youtube.com/watch?v=${fixtureVideoId}`;
const expectedCuePath = path.join(extensionRoot, "test/fixtures/captions/standard-10min.expected.json");
const json3FixturePath = path.join(extensionRoot, "test/fixtures/captions/standard-10min.json3");
const playerFixturePath = path.join(skillRoot, "fixtures/player.html");
const defaultServerUrl = "http://127.0.0.1:8765";
const youtubeUrlPattern = /^https:\/\/(?:[a-z0-9-]+\.)*(?:youtube\.com|ytimg\.com|googlevideo\.com)\//i;
const maxLogCharacters = 500_000;

function usage() {
  return `Usage: scripts/verify [--server-url <origin>]\n       scripts/verify doctor [--server-url <origin>]\n\n--server-url phải là origin http(s), không path, query, fragment hoặc credential.`;
}

function failUsage(message) {
  console.error(`[verify] ${message}`);
  console.error(usage());
  process.exit(2);
}

function normalizeServerUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error(`server URL không hợp lệ: ${input}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("server URL phải dùng http hoặc https");
  }
  if (url.username || url.password) {
    throw new Error("server URL không được chứa credential");
  }
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new Error("server URL phải là origin, không path/query/fragment");
  }
  return url.origin;
}

function parseArgs(argv) {
  const args = [...argv];
  let command = "run";
  if (args[0] === "doctor") {
    command = "doctor";
    args.shift();
  } else if (args[0] === "run") {
    args.shift();
  }

  const result = { command, serverUrl: null, help: false };
  while (args.length > 0) {
    const arg = args.shift();
    if (arg === "--help" || arg === "-h") {
      result.help = true;
    } else if (arg === "--server-url") {
      const value = args.shift();
      if (!value) failUsage("--server-url thiếu giá trị");
      try {
        result.serverUrl = normalizeServerUrl(value);
      } catch (error) {
        failUsage(error.message);
      }
    } else {
      failUsage(`tham số không biết: ${arg}`);
    }
  }
  return result;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function appendCapped(current, chunk) {
  const next = current + chunk;
  if (next.length <= maxLogCharacters) return next;
  return next.slice(next.length - maxLogCharacters);
}

function sanitizeSecretText(text, secrets) {
  let output = text;
  for (const secret of secrets) {
    if (secret && secret.length >= 8) output = output.split(secret).join("[redacted]");
  }
  output = output.replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[redacted]");
  output = output.replace(/((?:authorization|credential|api[_-]?key|token)\s*[:=]\s*)([^\s,;\]}"']+)/gi, "$1[redacted]");
  return output;
}

async function pathExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function sha256File(filePath) {
  const content = await fs.readFile(filePath);
  return createHash("sha256").update(content).digest("hex");
}

function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout = appendCapped(stdout, chunk.toString());
    });
    child.stderr.on("data", (chunk) => {
      stderr = appendCapped(stderr, chunk.toString());
    });
    child.on("error", reject);
    child.on("close", (code, signal) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${command} ${args.join(" ")} thoát code=${code ?? "null"} signal=${signal ?? "none"}\n${stderr}`));
      }
    });
  });
}

async function ensureNpmCi(directory, label) {
  const lockPath = path.join(directory, "package-lock.json");
  const hash = await sha256File(lockPath);
  const stampPath = path.join(directory, "node_modules/.dubflow-lock-sha256");
  if ((await pathExists(stampPath)) && (await fs.readFile(stampPath, "utf8")) === hash) {
    console.log(`[verify] dependency ${label} đã khớp lock`);
    return;
  }
  console.log(`[verify] npm ci cho ${label}`);
  await runCommand(process.platform === "win32" ? "npm.cmd" : "npm", ["ci", "--no-audit", "--no-fund"], { cwd: directory });
  await fs.mkdir(path.dirname(stampPath), { recursive: true });
  await fs.writeFile(stampPath, hash);
}

async function ensurePlaywrightBrowser() {
  console.log("[verify] kiểm tra Chromium của Playwright");
  const args = ["playwright", "install"];
  if (process.env.DUBFLOW_PLAYWRIGHT_WITH_DEPS === "1") args.push("--with-deps");
  args.push("chromium");
  await runCommand(process.platform === "win32" ? "npx.cmd" : "npx", args, { cwd: skillRoot });
}

function serverPythonPath() {
  return process.platform === "win32"
    ? path.join(serverRoot, ".venv", "Scripts", "python.exe")
    : path.join(serverRoot, ".venv", "bin", "python");
}

async function ensureServerDeps() {
  console.log("[verify] uv sync cho server");
  await runCommand("uv", ["sync", "--locked"], { cwd: serverRoot });
  if (!(await pathExists(serverPythonPath()))) {
    throw new Error(`không thấy Python virtualenv của server tại ${serverPythonPath()}`);
  }
}

async function isPortFree(port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once("error", () => resolve(false));
    probe.once("listening", () => {
      probe.close(() => resolve(true));
    });
    probe.listen(port, "127.0.0.1");
  });
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.once("listening", () => {
      const address = probe.address();
      probe.close(() => resolve(address.port));
    });
    probe.listen(0, "127.0.0.1");
  });
}

async function chooseServerPort() {
  if (await isPortFree(8765)) return 8765;
  return freePort();
}

function spawnServer(port, dataHome) {
  const env = {
    ...process.env,
    XDG_DATA_HOME: dataHome,
    YD_BIND: process.env.YD_BIND ?? "127.0.0.1",
    YD_TTS: process.env.YD_TTS ?? "fake",
  };
  const child = spawn(
    serverPythonPath(),
    ["-m", "uvicorn", "dubflow_server.app:app", "--host", "127.0.0.1", "--port", String(port), "--log-level", "info"],
    { cwd: serverRoot, env, stdio: ["ignore", "pipe", "pipe"] },
  );
  const state = { child, pid: child.pid, output: "" };
  child.on("error", (error) => {
    state.spawnError = error;
    state.output = appendCapped(state.output, `spawn error: ${error.message}\n`);
  });
  child.stdout.on("data", (chunk) => {
    state.output = appendCapped(state.output, chunk.toString());
  });
  child.stderr.on("data", (chunk) => {
    state.output = appendCapped(state.output, chunk.toString());
  });
  return state;
}

async function fetchHealth(serverUrl, timeoutMs = 1800) {
  const response = await fetch(new URL("/v1/health", serverUrl), {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await response.json().catch(() => null);
  return { status: response.status, ok: response.ok, body };
}

async function waitForServerHealth(serverUrl, childState, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = "chưa gọi được";
  while (Date.now() < deadline) {
    if (childState?.spawnError) {
      throw new Error(`không spawn được server: ${childState.spawnError.message}`);
    }
    if (childState && (childState.child.exitCode !== null || childState.child.signalCode !== null)) {
      throw new Error(`server tự chạy thoát sớm code=${childState.child.exitCode ?? "null"} signal=${childState.child.signalCode ?? "none"}`);
    }
    try {
      const health = await fetchHealth(serverUrl);
      if (health.ok && health.body && typeof health.body.state === "string" && health.body.state !== "loading") {
        if (health.body.state === "error") throw new Error("server health báo state=error");
        return health;
      }
      lastError = `HTTP ${health.status}, state=${health.body?.state ?? "không có"}`;
    } catch (error) {
      lastError = error.message;
    }
    await delay(250);
  }
  throw new Error(`server không sẵn sàng sau ${timeoutMs}ms: ${lastError}`);
}

async function readJson(filePath) {
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}

function countTextualJson3Events(payload) {
  return (payload.events ?? []).filter((event) => {
    const text = (event.segs ?? []).map((segment) => segment.utf8 ?? "").join("");
    return text.length > 0 && !/^[\r\n]+$/.test(text);
  }).length;
}

function fixtureHtml(template, expectedCueCount) {
  return template
    .replaceAll("__VIDEO_ID__", fixtureVideoId)
    .replaceAll("__EXPECTED_CUE_COUNT__", String(expectedCueCount));
}

async function waitForExtensionServiceWorker(context, timeoutMs = 10_000) {
  return new Promise((resolve, reject) => {
    const finish = (worker) => {
      clearTimeout(timer);
      context.off("serviceworker", onServiceWorker);
      resolve(worker);
    };
    const timer = setTimeout(() => {
      context.off("serviceworker", onServiceWorker);
      reject(new Error("không thấy service worker của extension sau 10s"));
    }, timeoutMs);
    function onServiceWorker(worker) {
      if (worker.url().startsWith("chrome-extension://")) finish(worker);
    }
    context.on("serviceworker", onServiceWorker);
    const existing = context.serviceWorkers().find((worker) => worker.url().startsWith("chrome-extension://"));
    if (existing) finish(existing);
  });
}

function evidenceWriter(evidenceDir) {
  return async function writeEvidenceFile(name, content) {
    const target = path.join(evidenceDir, name);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content);
    return target;
  };
}

function addResult(results, feature, status, detail) {
  results.push({ feature, status, detail });
  const marker = status === "pass" ? "PASS" : status === "skip" ? "SKIP" : "FAIL";
  console.log(`[verify] ${marker} ${feature}: ${detail}`);
}

async function writeAriaSnapshot(page, writeFile, name) {
  try {
    const snapshot = await page.locator("body").ariaSnapshot();
    await writeFile(name, `${snapshot}\n`);
  } catch (error) {
    await writeFile(name, `không chụp được aria snapshot: ${error.message}\n`);
  }
}

async function waitForOriginLog(getLog, extensionId, timeoutMs = 6_000) {
  const deadline = Date.now() + timeoutMs;
  const pattern = new RegExp(`request method=GET path=/v1/health status=\\d+ origin=chrome-extension://${extensionId}(?:\\s|$)`);
  while (Date.now() < deadline) {
    if (pattern.test(getLog())) return true;
    await delay(200);
  }
  return pattern.test(getLog());
}

async function verifyBrowserAndFixture({
  chromium,
  serverOwned,
  extensionPackageRoot,
  getServerLog,
  expectedCues,
  evidenceDir,
  results,
  writeFile,
  browserHandle,
}) {
  const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), "dubflow-verify-profile-"));
  browserHandle.profileDir = profileDir;
  let context;
  let browserLog = "";
  browserHandle.browserLog = () => browserLog;
  const networkLog = [];
  const recordConsole = (pageName) => (message) => {
    browserLog = appendCapped(browserLog, `[${pageName}] ${message.type()}: ${message.text()}\n`);
  };

  try {
    const extensionArgs = [
      `--disable-extensions-except=${extensionPackageRoot}`,
      `--load-extension=${extensionPackageRoot}`,
      "--disable-component-extensions-with-background-pages",
      "--no-first-run",
      "--no-default-browser-check",
    ];
    context = await chromium.launchPersistentContext(profileDir, {
      channel: "chromium",
      headless: true,
      viewport: { width: 1280, height: 800 },
      args: extensionArgs,
    });
    browserHandle.context = context;

    let serviceWorker = null;
    let extensionId = null;
    try {
      serviceWorker = await waitForExtensionServiceWorker(context);
      extensionId = new URL(serviceWorker.url()).host;
      browserHandle.extensionId = extensionId;
      addResult(results, "server-health", "pass", `extension service worker nạp với id ${extensionId}`);
    } catch (error) {
      addResult(results, "server-health", "fail", error.message);
    }

    const template = await fs.readFile(playerFixturePath, "utf8");
    const json3Payload = await fs.readFile(json3FixturePath, "utf8");
    await context.route(youtubeUrlPattern, async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === "www.youtube.com" && url.pathname === "/watch" && url.searchParams.get("v") === fixtureVideoId) {
        networkLog.push({ url: url.origin + url.pathname + "?v=" + fixtureVideoId, action: "fulfilled-player-fixture" });
        await route.fulfill({
          status: 200,
          contentType: "text/html; charset=utf-8",
          body: fixtureHtml(template, expectedCues.length),
        });
      } else if (url.hostname === "www.youtube.com" && url.pathname === "/api/timedtext") {
        networkLog.push({ url: url.origin + url.pathname, action: "fulfilled-json3-fixture" });
        await route.fulfill({ status: 200, contentType: "application/json; charset=utf-8", body: json3Payload });
      } else {
        networkLog.push({ url: url.origin + url.pathname, action: "blocked-no-youtube-network" });
        await route.abort();
      }
    });

    const page = await context.newPage();
    page.on("console", recordConsole("fixture"));
    page.on("pageerror", (error) => {
      browserLog = appendCapped(browserLog, `[fixture] pageerror: ${error.message}\n`);
    });
    await page.goto(fixtureUrl, { waitUntil: "domcontentloaded", timeout: 15_000 });
    await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);

    const moviePlayerCount = await page.locator("#movie_player").count();
    const rightControlsCount = await page.locator("#movie_player .ytp-right-controls").count();
    addResult(
      results,
      "player-button",
      moviePlayerCount === 1 && rightControlsCount === 1 ? "pass" : "fail",
      `fixture có #movie_player=${moviePlayerCount}, .ytp-right-controls=${rightControlsCount}`,
    );

    let pageCueCount = -1;
    let cueError = "";
    try {
      const track = await page.evaluate(async () => {
        const [caption] = window.ytInitialPlayerResponse.captions.playerCaptionsTracklistRenderer.captionTracks;
        const response = await fetch(caption.baseUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      });
      pageCueCount = countTextualJson3Events(track);
    } catch (error) {
      cueError = error.message;
    }
    const countMatches = pageCueCount > 0 && pageCueCount === expectedCues.length;
    addResult(
      results,
      "player-button",
      countMatches ? "pass" : "fail",
      countMatches
        ? `fixture trả ${pageCueCount} cue, khớp expected và track tổng hợp`
        : `fixture trả ${pageCueCount}, expected=${expectedCues.length}${cueError ? `, lỗi=${cueError}` : ""}`,
    );

    await page.waitForSelector("[data-dubflow-player-button]", { timeout: 3_000 }).catch(() => undefined);
    const buttonCount = await page.locator("#movie_player .ytp-right-controls [data-dubflow-player-button]").count();
    addResult(
      results,
      "player-button",
      buttonCount === 1 ? "pass" : "fail",
      `nút DubFlow trong .ytp-right-controls xuất hiện ${buttonCount} lần`,
    );

    const placement = await page.evaluate(() => {
      const button = document.querySelector("#movie_player .ytp-right-controls [data-dubflow-player-button]");
      const autoplay = document.querySelector(
        '#movie_player .ytp-right-controls > .ytp-right-controls-left > button[data-tooltip-target-id="ytp-autonav-toggle-button"]',
      );
      const nextElement = button?.nextElementSibling ?? null;
      return {
        autoplayFound: autoplay !== null,
        sameParent: Boolean(button && autoplay && button.parentElement === autoplay.parentElement),
        immediatePreviousSibling: Boolean(button && autoplay && button.nextElementSibling === autoplay),
        nextElement: nextElement ? `${nextElement.tagName.toLowerCase()}.${nextElement.className}` : "không có",
      };
    });
    const placementPass = buttonCount === 1 && placement.autoplayFound && placement.sameParent && placement.immediatePreviousSibling;
    addResult(
      results,
      "player-button",
      placementPass ? "pass" : "fail",
      placementPass
        ? "nút DubFlow là sibling ngay trước autoplay trong .ytp-right-controls-left"
        : `nút DubFlow không đứng ngay trước autoplay: autoplayFound=${placement.autoplayFound}, sameParent=${placement.sameParent}, immediatePrevious=${placement.immediatePreviousSibling}, next=${placement.nextElement}`,
    );

    await page.screenshot({ path: path.join(evidenceDir, "fixture-player.png"), fullPage: true });
    await writeAriaSnapshot(page, writeFile, "fixture-player.aria.txt");

    const manifest = await readJson(path.join(extensionPackageRoot, "manifest.json"));
    const hasServerHostPermission = manifest.host_permissions !== undefined || manifest.optional_host_permissions !== undefined;
    addResult(
      results,
      "server-health",
      hasServerHostPermission ? "fail" : "pass",
      hasServerHostPermission ? "manifest còn host_permissions hoặc optional_host_permissions" : "manifest không có host_permissions/optional_host_permissions",
    );

    const popupPath = manifest.action?.default_popup;
    if (!popupPath) {
      addResult(results, "popup-health", "fail", "manifest chưa có action.default_popup; snapshot hiện tại chưa có popup thật");
    } else if (!extensionId) {
      addResult(results, "popup-health", "fail", "không xác định được extension id nên không mở được popup");
    } else {
      const popup = await context.newPage();
      popup.on("console", recordConsole("popup"));
      popup.on("pageerror", (error) => {
        browserLog = appendCapped(browserLog, `[popup] pageerror: ${error.message}\n`);
      });
      const popupUrl = `chrome-extension://${extensionId}/${popupPath}`;
      await popup.goto(popupUrl, { waitUntil: "domcontentloaded", timeout: 10_000 });
      let serverOkVisible = false;
      try {
        await popup.getByText("Server: OK", { exact: true }).waitFor({ timeout: 6_000 });
        serverOkVisible = true;
      } catch {
        serverOkVisible = false;
      }
      const bodyText = await popup.locator("body").innerText().catch(() => "");
      addResult(
        results,
        "popup-health",
        serverOkVisible ? "pass" : "fail",
        serverOkVisible ? "popup hiện đúng Server: OK" : `popup không hiện Server: OK; body=${bodyText.slice(0, 160).replaceAll("\n", " | ")}`,
      );
      await popup.locator("[data-dubflow-popup]").screenshot({ path: path.join(evidenceDir, "popup.png"), timeout: 5000 });
      await writeAriaSnapshot(popup, writeFile, "popup.aria.txt");
    }

    if (serverOwned && extensionId && popupPath) {
      const foundOrigin = await waitForOriginLog(getServerLog, extensionId);
      addResult(
        results,
        "popup-health",
        foundOrigin ? "pass" : "fail",
        foundOrigin
          ? `log server có /v1/health với Origin chrome-extension://${extensionId}`
          : `log server chưa có /v1/health với Origin chrome-extension://${extensionId}`,
      );
    } else if (!serverOwned) {
      addResult(results, "server-health", "skip", "server ngoài qua --server-url: không đọc được log của server nên bỏ kiểm Origin");
    }

    await writeFile("network.json", `${JSON.stringify(networkLog, null, 2)}\n`);
    return browserHandle;
  } catch (error) {
    addResult(results, "server-health", "fail", `lỗi browser/fixture: ${error.message}`);
    return browserHandle;
  }
}

async function stopOwnedServer(serverState) {
  if (!serverState?.child || (serverState.child.exitCode !== null || serverState.child.signalCode !== null)) return;
  const child = serverState.child;
  child.kill("SIGTERM");
  const exited = await Promise.race([
    new Promise((resolve) => child.once("exit", () => resolve(true))),
    delay(5_000).then(() => false),
  ]);
  if (!exited && child.exitCode === null && child.signalCode === null) {
    child.kill("SIGKILL");
    await new Promise((resolve) => child.once("exit", resolve)).catch(() => undefined);
  }
}

function tokenDirectoryCandidates(serverDataHome) {
  if (serverDataHome) {
    return [serverDataHome, path.join(serverDataHome, "dubflow"), path.join(serverDataHome, "dubflow-server")];
  }
  const candidates = [];
  if (process.env.YD_DATA_DIR) candidates.push(process.env.YD_DATA_DIR);
  const xdgHome = process.env.XDG_DATA_HOME ?? path.join(os.homedir(), ".local", "share");
  if (process.platform === "darwin") {
    candidates.push(
      path.join(os.homedir(), "Library", "Application Support", "dubflow"),
      path.join(os.homedir(), "Library", "Application Support", "DubFlow"),
    );
  } else if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    candidates.push(path.join(process.env.LOCALAPPDATA, "DubFlow"), path.join(process.env.LOCALAPPDATA, "dubflow"));
  } else {
    candidates.push(path.join(xdgHome, "dubflow"), path.join(xdgHome, "DubFlow"), path.join(xdgHome, "dubflow-server"));
  }
  return [...new Set(candidates)];
}

async function readServerTokenIfPresent(serverDataHome) {
  const fileNames = ["token", "token.txt", "server-token", "server-token.txt", "auth-token", "auth-token.txt"];
  for (const directory of tokenDirectoryCandidates(serverDataHome)) {
    for (const fileName of fileNames) {
      const filePath = path.join(directory, fileName);
      try {
        const value = (await fs.readFile(filePath, "utf8")).trim();
        if (value) return { value, filePath };
      } catch {
      }
    }
  }
  return null;
}

async function runDoctor(serverUrlInput) {
  const serverUrl = serverUrlInput ?? defaultServerUrl;
  const checks = [];
  const add = (name, ok, detail) => {
    checks.push({ name, ok, detail });
    console.log(`[doctor] ${ok ? "PASS" : "FAIL"} ${name}: ${detail}`);
  };
  add("node", Number(process.versions.node.split(".")[0]) >= 20, `node ${process.versions.node}`);
  add("extension-manifest", existsSync(path.join(extensionRoot, "manifest.json")), extensionRoot);
  add("verify-fixture", existsSync(playerFixturePath), playerFixturePath);
  try {
    const health = await fetchHealth(serverUrl);
    add("server-health", health.ok, `${serverUrl} HTTP ${health.status}, state=${health.body?.state ?? "không có"}`);
  } catch (error) {
    add("server-health", false, `${serverUrl}: ${error.message}`);
  }
  process.exitCode = checks.every((check) => check.ok) ? 0 : 1;
}

async function runVerification(options) {
  const runId = `${new Date().toISOString().replaceAll(/[:.]/g, "-")}-${process.pid}`;
  const evidenceDir = path.join(evidenceRoot, runId);
  await fs.mkdir(evidenceDir, { recursive: true });
  const writeFile = evidenceWriter(evidenceDir);
  const results = [];
  let chromium = null;
  let serverState = null;
  let serverOwned = false;
  let serverDataHome = null;
  let extensionStageDir = null;
  let browserHandle = { browserLog: () => "", context: null, extensionId: null, profileDir: null };
  let serverUrl = options.serverUrl;
  let fatal = null;
  let tokenInfo = null;

  async function cleanup() {
    if (browserHandle.context) {
      await browserHandle.context.close().catch((error) => {
        console.error(`[verify] cleanup browser lỗi: ${error.message}`);
      });
      browserHandle.context = null;
    }
    if (browserHandle.profileDir) {
      await fs.rm(browserHandle.profileDir, { recursive: true, force: true });
      browserHandle.profileDir = null;
    }
    if (extensionStageDir) {
      await fs.rm(extensionStageDir, { recursive: true, force: true });
      extensionStageDir = null;
    }
    if (serverOwned && serverState) {
      await stopOwnedServer(serverState);
      console.log(`[verify] cleanup đã dừng đúng PID server do verify tạo: ${serverState.pid}`);
    } else if (serverState) {
      console.log("[verify] cleanup không kill server ngoài");
    }
    if (serverDataHome) {
      await fs.rm(serverDataHome, { recursive: true, force: true });
      serverDataHome = null;
    }
  }

  const signalHandler = async (signal) => {
    console.error(`[verify] nhận ${signal}, cleanup trước khi thoát`);
    await cleanup();
    process.exit(signal === "SIGINT" ? 130 : 143);
  };
  process.once("SIGINT", () => void signalHandler("SIGINT"));
  process.once("SIGTERM", () => void signalHandler("SIGTERM"));

  try {
    console.log(`[verify] evidence: ${path.relative(repoRoot, evidenceDir)}`);
    await ensureNpmCi(skillRoot, "skill verify");
    const playwright = await import("playwright");
    chromium = playwright.chromium;
    await ensurePlaywrightBrowser();
    await ensureNpmCi(extensionRoot, "extension");
    await ensureServerDeps();

    const expectedCues = await readJson(expectedCuePath);

    serverOwned = !options.serverUrl;
    if (serverOwned) {
      const port = await chooseServerPort();
      serverUrl = `http://127.0.0.1:${port}`;
      serverDataHome = await fs.mkdtemp(path.join(os.tmpdir(), "dubflow-verify-server-data-"));
      serverState = spawnServer(port, serverDataHome);
      console.log(`[verify] server tự chạy pid=${serverState.pid} tại ${serverUrl}`);
    } else {
      serverState = { child: null, pid: null, output: "" };
      console.log(`[verify] dùng server ngoài tại ${serverUrl}; cleanup sẽ không kill`);
    }

    const health = await waitForServerHealth(serverUrl, serverOwned ? serverState : null);
    addResult(results, "server-health", "pass", `GET /v1/health không token trả HTTP ${health.status}, state=${health.body.state}`);
    await writeFile("server-health.json", `${JSON.stringify(health.body, null, 2)}\n`);

    tokenInfo = await readServerTokenIfPresent(serverDataHome);
    if (tokenInfo) {
      console.log(`[verify] đã đọc token server từ thư mục dữ liệu; token không ghi vào evidence`);
    } else {
      console.log("[verify] không thấy token server trong thư mục dữ liệu; /v1/health không cần token");
    }

    console.log("[verify] build extension với DUBFLOW_SERVER_URL vào dist tạm");
    extensionStageDir = await fs.mkdtemp(path.join(os.tmpdir(), "dubflow-verify-extension-"));
    await fs.copyFile(path.join(extensionRoot, "manifest.json"), path.join(extensionStageDir, "manifest.json"));
    await runCommand(
      process.platform === "win32" ? "npm.cmd" : "npm",
      ["run", "build", "--", "--out-dir", path.join(extensionStageDir, "dist")],
      {
        cwd: extensionRoot,
        env: { ...process.env, DUBFLOW_SERVER_URL: serverUrl },
      },
    );

    browserHandle = await verifyBrowserAndFixture({
      chromium,
      serverOwned,
      extensionPackageRoot: extensionStageDir,
      getServerLog: () => serverState?.output ?? "",
      expectedCues,
      evidenceDir,
      results,
      writeFile,
      browserHandle,
    });
  } catch (error) {
    fatal = error;
    addResult(results, "server-health", "fail", `lỗi khởi chạy/verify: ${error.message}`);
  } finally {
    await cleanup();
  }

  const secrets = tokenInfo?.value ? [tokenInfo.value] : [];
  const serverLog = sanitizeSecretText(serverState?.output ?? "", secrets);
  const browserLog = sanitizeSecretText(browserHandle.browserLog(), secrets);
  await writeFile("server.log", serverLog || "server ngoài hoặc server không ghi log\n");
  await writeFile("browser-console.log", browserLog || "không có console browser\n");

  const failed = results.filter((result) => result.status === "fail");
  const passed = results.filter((result) => result.status === "pass");
  const skipped = results.filter((result) => result.status === "skip");
  const artifactNames = [...new Set([...(await fs.readdir(evidenceDir)), "run.json", "summary.md"])].sort();
  const runMetadata = {
    runId,
    finishedAt: new Date().toISOString(),
    platform: `${process.platform}/${process.arch}`,
    serverUrl,
    serverOwned,
    extensionId: browserHandle.extensionId ?? null,
    tokenFound: Boolean(tokenInfo),
    evidenceDir: path.relative(repoRoot, evidenceDir),
    counts: { pass: passed.length, fail: failed.length, skip: skipped.length },
    results,
    artifacts: artifactNames,
  };
  await writeFile("run.json", `${JSON.stringify(runMetadata, null, 2)}\n`);

  const lines = [
    "# DubFlow verify summary",
    "",
    `- Run: \`${runId}\``,
    `- Platform: \`${process.platform}/${process.arch}\``,
    `- Server: \`${serverUrl ?? "chưa khởi chạy"}\` (${serverOwned ? "do verify tạo" : "server ngoài"})`,
    `- Kết quả: ${passed.length} pass, ${failed.length} fail, ${skipped.length} skip`,
    "",
    "## Checks",
    ...results.map((result) => `- **${result.status}** \`${result.feature}\`: ${result.detail}`),
    "",
    "Evidence nằm cùng thư mục summary này và không bị cleanup xóa.",
  ];
  if (fatal) lines.push("", `Fatal setup error: ${fatal.message}`);
  await writeFile("summary.md", `${lines.join("\n")}\n`);

  console.log(`[verify] evidence giữ tại ${path.relative(repoRoot, evidenceDir)}`);
  if (failed.length > 0) {
    console.error(`[verify] FAIL: ${failed.length} kiểm tra trượt; xem ${path.join(path.relative(repoRoot, evidenceDir), "summary.md")}`);
    process.exitCode = 1;
  } else {
    console.log(`[verify] PASS: ${passed.length} kiểm tra đạt`);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(usage());
    return;
  }
  if (options.command === "doctor") {
    await runDoctor(options.serverUrl);
    return;
  }
  await runVerification(options);
}

main().catch((error) => {
  console.error(`[verify] lỗi không bắt được: ${error.stack ?? error.message}`);
  process.exitCode = 1;
});
