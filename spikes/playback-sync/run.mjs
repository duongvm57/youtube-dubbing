import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import { createReadStream, existsSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { promisify } from "node:util";
import jpeg from "jpeg-js";
import { chromium } from "playwright";
import { allClips, frameRate, sampleRate, scenarioNames, videoDurationS, videoHeight, videoWidth } from "./src/scenario.mjs";
import { validateResults } from "./src/validate-results.mjs";

const spikeRoot = path.dirname(fileURLToPath(import.meta.url));
const mediaRoot = path.join(spikeRoot, "media");
const resultsRoot = path.join(spikeRoot, "results");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseOptions(argv) {
  const options = { iterations: 5, validateOnly: null };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--iterations") {
      const value = Number(argv[index + 1]);
      options.iterations = Number.isInteger(value) && value > 0 ? value : 5;
      index += 1;
    } else if (argv[index] === "--validate-only") {
      options.validateOnly = argv[index + 1] ?? null;
      index += 1;
    }
  }
  return options;
}

function printValidation(validation) {
  if (validation.ok) {
    console.log("[spike] validation ok");
    return;
  }
  console.error(`[spike] validation failed: ${validation.failures.length} failure(s)`);
  for (const failure of validation.failures) console.error(`[spike] ${failure.code}: ${failure.message}`);
}

async function validateExistingOutput(filePath) {
  const resolvedPath = path.resolve(filePath);
  const output = JSON.parse(await fs.readFile(resolvedPath, "utf8"));
  const validation = validateResults(output);
  output.validation = validation;
  await fs.writeFile(resolvedPath, `${JSON.stringify(output, null, 2)}\n`);
  console.log(`[spike] wrote validation evidence ${resolvedPath}`);
  printValidation(validation);
  return validation.ok ? 0 : 1;
}

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

async function isExecutableFile(filePath) {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return false;
    return process.platform === "win32" || (stat.mode & 0o111) !== 0;
  } catch {
    return false;
  }
}

async function systemFfmpeg() {
  try {
    await execFileAsync("ffmpeg", ["-version"], { timeout: 5000 });
    return { path: "ffmpeg", source: "PATH" };
  } catch {
    return null;
  }
}

function playwrightCacheRoot() {
  let directory = path.dirname(chromium.executablePath());
  while (true) {
    if (path.basename(directory) === "ms-playwright") return directory;
    const parent = path.dirname(directory);
    if (parent === directory) return null;
    directory = parent;
  }
}

async function findFfmpegExecutable(directory, depth = 2) {
  let entries = [];
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch {
    return null;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const lowerName = entry.name.toLowerCase();
    const matches = process.platform === "win32" ? lowerName.startsWith("ffmpeg") && lowerName.endsWith(".exe") : lowerName.startsWith("ffmpeg");
    const filePath = path.join(directory, entry.name);
    if (matches && await isExecutableFile(filePath)) return filePath;
  }
  if (depth <= 0) return null;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const found = await findFfmpegExecutable(path.join(directory, entry.name), depth - 1);
    if (found) return found;
  }
  return null;
}

async function playwrightFfmpeg() {
  const cacheRoot = playwrightCacheRoot();
  if (!cacheRoot) return null;
  let entries = [];
  try {
    entries = await fs.readdir(cacheRoot, { withFileTypes: true });
  } catch {
    return null;
  }
  const ffmpegDirectories = entries
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("ffmpeg-"))
    .map((entry) => entry.name)
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  for (const directory of ffmpegDirectories) {
    const found = await findFfmpegExecutable(path.join(cacheRoot, directory));
    if (found) return { path: found, source: `playwright-cache:${directory}` };
  }
  return null;
}

async function resolveFfmpeg() {
  const explicit = process.env.PLAYBACK_SYNC_FFMPEG ?? process.env.FFMPEG_PATH;
  if (explicit) {
    if (await isExecutableFile(explicit)) return { path: explicit, source: "environment" };
    throw new Error(`PLAYBACK_SYNC_FFMPEG/FFMPEG_PATH không phải executable: ${explicit}`);
  }
  const system = await systemFfmpeg();
  if (system) return system;
  const bundled = await playwrightFfmpeg();
  if (bundled) return bundled;
  throw new Error("Không tìm thấy ffmpeg. Cài bằng `npx playwright install ffmpeg` hoặc cài ffmpeg trên PATH; có thể override bằng PLAYBACK_SYNC_FFMPEG.");
}

async function ffmpegVersion(ffmpegPath) {
  const { stdout } = await execFileAsync(ffmpegPath, ["-version"], { timeout: 5000 });
  return stdout.split("\n")[0] ?? "unknown";
}

function writeWav(filePath, frequency, durationS, volume = 0.45) {
  const frames = Math.round(durationS * sampleRate);
  const dataSize = frames * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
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
  buffer.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < frames; i += 1) {
    const t = i / sampleRate;
    const envelope = Math.min(1, i / (sampleRate * 0.015), (frames - i) / (sampleRate * 0.02));
    const sample = Math.sin(2 * Math.PI * frequency * t) * volume * envelope;
    buffer.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }
  return fs.writeFile(filePath, buffer);
}

function makeFrame(frameIndex, qualityNoise) {
  const data = Buffer.alloc(videoWidth * videoHeight * 4);
  for (let y = 0; y < videoHeight; y += 1) {
    for (let x = 0; x < videoWidth; x += 1) {
      const offset = (y * videoWidth + x) * 4;
      const stripe = Math.floor((x + frameIndex * 3) / 16) % 2;
      const scan = Math.floor(y / 12) % 2;
      data[offset] = (40 + x * 2 + frameIndex * 5 + qualityNoise) % 256;
      data[offset + 1] = stripe ? 180 : 45;
      data[offset + 2] = scan ? 120 : 210;
      data[offset + 3] = 255;
    }
  }
  return data;
}

async function generateVideoVariant(ffmpegPath, fileName, crf, jpegQuality, qualityNoise) {
  const outputPath = path.join(mediaRoot, fileName);
  if (existsSync(outputPath)) return;
  const frames = Math.round(videoDurationS * frameRate);
  const chunks = [];
  for (let frame = 0; frame < frames; frame += 1) {
    const encoded = jpeg.encode({ data: makeFrame(frame, qualityNoise), width: videoWidth, height: videoHeight }, jpegQuality);
    chunks.push(encoded.data);
  }
  const input = Buffer.concat(chunks);
  await new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath, [
      "-y",
      "-f", "image2pipe",
      "-vcodec", "mjpeg",
      "-framerate", String(frameRate),
      "-i", "pipe:0",
      "-c:v", "libvpx-vp9",
      "-pix_fmt", "yuv420p",
      "-deadline", "realtime",
      "-cpu-used", "8",
      "-crf", String(crf),
      "-b:v", "0",
      outputPath
    ], { stdio: ["pipe", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg thoát ${code}: ${stderr.slice(-1000)}`));
    });
    child.stdin.end(input);
  });
}

async function ensureMedia(ffmpegPath) {
  await fs.mkdir(mediaRoot, { recursive: true });
  await fs.mkdir(path.join(mediaRoot, "clips"), { recursive: true });
  const jobs = [];
  for (const clip of allClips) {
    const directory = path.join(mediaRoot, "clips", clip.videoId);
    await fs.mkdir(directory, { recursive: true });
    const filePath = path.join(directory, `${clip.id}.wav`);
    if (!existsSync(filePath)) jobs.push(writeWav(filePath, clip.frequency, clip.durationS, 0.48));
  }
  const backgroundPath = path.join(mediaRoot, "background.wav");
  if (!existsSync(backgroundPath)) jobs.push(writeWav(backgroundPath, 190, videoDurationS, 0.24));
  jobs.push(generateVideoVariant(ffmpegPath, "fixture-video-low.webm", 44, 58, 0));
  jobs.push(generateVideoVariant(ffmpegPath, "fixture-video-high.webm", 30, 88, 25));
  await Promise.all(jobs);
}

function contentType(filePath) {
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.endsWith(".js") || filePath.endsWith(".mjs")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".wav")) return "audio/wav";
  if (filePath.endsWith(".webm")) return "video/webm";
  return "application/octet-stream";
}

async function startServer(stats) {
  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://127.0.0.1");
      let pathname = decodeURIComponent(url.pathname);
      if (pathname === "/") pathname = "/src/harness.html";
      const filePath = path.normalize(path.join(spikeRoot, pathname));
      if (!filePath.startsWith(spikeRoot)) {
        response.writeHead(403);
        response.end();
        return;
      }
      if (!existsSync(filePath)) {
        response.writeHead(404);
        response.end("not found");
        return;
      }
      if (pathname.startsWith("/media/clips/")) {
        const latency = Number(url.searchParams.get("latency") ?? 0);
        stats.clipRequests += 1;
        if (latency > 0) await sleep(latency);
      } else if (pathname.startsWith("/media/")) {
        stats.mediaRequests += 1;
      }
      const stat = await fs.stat(filePath);
      stats.bytesServed += stat.size;
      response.writeHead(200, {
        "content-type": contentType(filePath),
        "content-length": stat.size,
        "cache-control": "no-store",
        "accept-ranges": "bytes"
      });
      createReadStream(filePath).pipe(response);
    } catch (error) {
      stats.serverErrors += 1;
      response.writeHead(500);
      response.end(String(error?.message ?? error));
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

function percentile(values, p) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function summarizeNumeric(values) {
  if (values.length === 0) return { count: 0, p50Ms: null, p95Ms: null, minMs: null, maxMs: null, meanMs: null };
  return {
    count: values.length,
    p50Ms: round1(percentile(values, 50)),
    p95Ms: round1(percentile(values, 95)),
    minMs: round1(Math.min(...values)),
    maxMs: round1(Math.max(...values)),
    meanMs: round1(values.reduce((sum, value) => sum + value, 0) / values.length)
  };
}

function round1(value) {
  return value === null ? null : Math.round(value * 10) / 10;
}

function mergeResults(results) {
  const scenarios = {};
  const series = {};
  for (const name of scenarioNames) {
    const rows = results.filter((result) => result.scenario === name);
    const counters = {};
    for (const row of rows) {
      for (const [key, value] of Object.entries(row.counters ?? {})) counters[key] = (counters[key] ?? 0) + value;
    }
    scenarios[name] = {
      iterations: rows.length,
      scenarioErrors: rows.filter((row) => row.extra?.scenarioError).map((row) => row.extra.scenarioError),
      counters,
      autoResumeViolations: rows.reduce((sum, row) => sum + (row.extra?.autoResumeObserved ?? 0), 0),
      restoration: {
        ratePassed: rows.filter((row) => row.restoration?.rateRestored).length,
        volumePassed: rows.filter((row) => row.restoration?.volumeRestored).length,
        total: rows.length
      },
      voiceStarted: rows.reduce((sum, row) => sum + (row.extra?.voiceStarted ?? 0), 0),
      voiceBoundaryCount: rows.reduce((sum, row) => sum + (row.voiceBoundary?.length ?? 0), 0),
      voiceSampleCount: rows.reduce((sum, row) => sum + (row.voiceSamples?.length ?? 0), 0),
      voiceDirectSampleCount: rows.reduce((sum, row) => sum + (row.voiceDirectSamples?.length ?? 0), 0),
      backgroundSampleCount: rows.reduce((sum, row) => sum + (row.backgroundSamples?.length ?? 0), 0)
    };
    for (const row of rows) {
      for (const item of row.voiceBoundary ?? []) {
        const key = `${name}/${item.tag}`;
        series[key] ??= { voiceAbsErrors: [], voiceSignedErrors: [], voiceSampleAbsErrors: [], voiceSampleSignedErrors: [], voiceDirectAbsErrors: [], voiceDirectSignedErrors: [], backgroundAbsErrors: [], backgroundSignedErrors: [] };
        series[key].voiceAbsErrors.push(item.absErrorMs);
        series[key].voiceSignedErrors.push(item.errorMs);
      }
      for (const item of row.voiceSamples ?? []) {
        const key = `${name}/${item.tag}`;
        series[key] ??= { voiceAbsErrors: [], voiceSignedErrors: [], voiceSampleAbsErrors: [], voiceSampleSignedErrors: [], voiceDirectAbsErrors: [], voiceDirectSignedErrors: [], backgroundAbsErrors: [], backgroundSignedErrors: [] };
        series[key].voiceSampleAbsErrors.push(item.absErrorMs);
        series[key].voiceSampleSignedErrors.push(item.errorMs);
      }
      for (const item of row.voiceDirectSamples ?? []) {
        const key = `${name}/${item.tag}`;
        series[key] ??= { voiceAbsErrors: [], voiceSignedErrors: [], voiceSampleAbsErrors: [], voiceSampleSignedErrors: [], voiceDirectAbsErrors: [], voiceDirectSignedErrors: [], backgroundAbsErrors: [], backgroundSignedErrors: [] };
        series[key].voiceDirectAbsErrors.push(item.absErrorMs);
        series[key].voiceDirectSignedErrors.push(item.errorMs);
      }
      for (const item of row.backgroundSamples ?? []) {
        const key = `${name}/${item.tag}`;
        series[key] ??= { voiceAbsErrors: [], voiceSignedErrors: [], voiceSampleAbsErrors: [], voiceSampleSignedErrors: [], voiceDirectAbsErrors: [], voiceDirectSignedErrors: [], backgroundAbsErrors: [], backgroundSignedErrors: [] };
        series[key].backgroundAbsErrors.push(item.absErrorMs);
        series[key].backgroundSignedErrors.push(item.errorMs);
      }
    }
  }
  const measurements = {};
  for (const [key, value] of Object.entries(series)) {
    measurements[key] = {
      voiceBoundaryAbsError: summarizeNumeric(value.voiceAbsErrors),
      voiceBoundarySignedMeanMs: value.voiceSignedErrors.length ? round1(value.voiceSignedErrors.reduce((a, b) => a + b, 0) / value.voiceSignedErrors.length) : null,
      voiceInstantAbsError: summarizeNumeric(value.voiceSampleAbsErrors),
      voiceInstantSignedMeanMs: value.voiceSampleSignedErrors.length ? round1(value.voiceSampleSignedErrors.reduce((a, b) => a + b, 0) / value.voiceSampleSignedErrors.length) : null,
      voiceDirectAbsError: summarizeNumeric(value.voiceDirectAbsErrors),
      voiceDirectSignedMeanMs: value.voiceDirectSignedErrors.length ? round1(value.voiceDirectSignedErrors.reduce((a, b) => a + b, 0) / value.voiceDirectSignedErrors.length) : null,
      backgroundAbsError: summarizeNumeric(value.backgroundAbsErrors),
      backgroundSignedMeanMs: value.backgroundSignedErrors.length ? round1(value.backgroundSignedErrors.reduce((a, b) => a + b, 0) / value.backgroundSignedErrors.length) : null
    };
  }
  return { scenarios, measurements };
}

async function sha256File(filePath) {
  return createHash("sha256").update(await fs.readFile(filePath)).digest("hex");
}

async function main() {
  const { iterations, validateOnly } = parseOptions(process.argv.slice(2));
  if (validateOnly) {
    process.exitCode = await validateExistingOutput(validateOnly);
    return;
  }
  const loadBefore = os.loadavg();
  const startedAt = new Date().toISOString();
  const ffmpeg = await resolveFfmpeg();
  const ffmpegVersionLine = await ffmpegVersion(ffmpeg.path);
  await ensureMedia(ffmpeg.path);
  await fs.mkdir(resultsRoot, { recursive: true });
  const stats = { clipRequests: 0, mediaRequests: 0, bytesServed: 0, serverErrors: 0 };
  const server = await startServer(stats);
  const port = server.address().port;
  const browser = await chromium.launch({
    headless: true,
    args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"]
  });
  const results = [];
  const browserConsoleErrors = [];
  try {
    for (const scenario of scenarioNames) {
      for (let iteration = 1; iteration <= iterations; iteration += 1) {
        const page = await browser.newPage();
        page.on("console", (message) => {
          if (message.type() === "error") browserConsoleErrors.push(`${scenario}/${iteration}: ${message.text()}`);
        });
        page.on("pageerror", (error) => browserConsoleErrors.push(`${scenario}/${iteration}: ${error.message}`));
        await page.goto(`http://127.0.0.1:${port}/src/harness.html`, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => typeof window.runPlaybackSyncScenario === "function");
        const result = await page.evaluate((name) => window.runPlaybackSyncScenario(name), scenario, { timeout: 0 });
        result.scenario = scenario;
        result.iteration = iteration;
        results.push(result);
        await page.close();
        console.log(`[spike] ${scenario} ${iteration}/${iterations}: voiceBoundary=${result.voiceBoundary.length}, voiceSamples=${result.voiceSamples?.length ?? 0}, directSamples=${result.voiceDirectSamples?.length ?? 0}, bgSamples=${result.backgroundSamples.length}, error=${result.extra?.scenarioError ?? "none"}`);
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }

  const merged = mergeResults(results);
  const mediaFiles = [
    "fixture-video-low.webm",
    "fixture-video-high.webm",
    "background.wav",
    `clips/fixture-spa-a/clip-0.wav`
  ];
  const mediaHashes = {};
  for (const file of mediaFiles) mediaHashes[file] = await sha256File(path.join(mediaRoot, file));
  const finishedAt = new Date().toISOString();
  const output = {
    startedAt,
    finishedAt,
    iterationsPerScenario: iterations,
    environment: {
      hostname: os.hostname(),
      platform: os.platform(),
      release: os.release(),
      arch: os.arch(),
      cpuModel: os.cpus()[0]?.model ?? "unknown",
      cpuCount: os.cpus().length,
      totalMemoryMiB: Math.round(os.totalmem() / 1024 / 1024),
      loadBefore: loadBefore.map((value) => Number(value.toFixed(2))),
      loadAfter: os.loadavg().map((value) => Number(value.toFixed(2))),
      node: process.version,
      playwright: require("playwright/package.json").version,
      chromium: browser.version(),
      chromiumExecutable: chromium.executablePath(),
      ffmpeg: {
        executable: ffmpeg.path,
        source: ffmpeg.source,
        version: ffmpegVersionLine
      }
    },
    measurementDefinition: {
      voiceBoundaryErrorMs: "videoRemainingMs - voiceRemainingMs tại boundary cue; voiceRemaining ước tính bằng đồng hồ wall-clock của phát lại trong scheduler, không đọc acoustic output; dương nghĩa là voice đi trước video, báo cáo abs cho p50/p95",
      voiceInstantErrorMs: "voiceWallMs - (video.currentTime - clip.startS)/video.playbackRate*1000 tại sample 75-100 ms; đây là wall-clock projection, dương nghĩa là voice đi trước video, báo cáo abs cho p50/p95",
      voiceDirectErrorMs: "(voice.currentTime - ((video.currentTime - clip.startS)/video.playbackRate)*voice.playbackRate)/voice.playbackRate*1000 tại sample 75-100 ms; đây là đọc trực tiếp media clock, dương nghĩa là voice đi trước video, báo cáo abs cho p50/p95",
      backgroundErrorMs: "(video.currentTime - background.currentTime) / video.playbackRate * 1000 tại sample 75-100 ms; dương nghĩa là video chạy trước nền, báo cáo abs cho p50/p95"
    },
    media: {
      generatedLocally: true,
      durationS: videoDurationS,
      width: videoWidth,
      height: videoHeight,
      frameRate,
      wavSampleRate: sampleRate,
      hashes: mediaHashes
    },
    serverStats: stats,
    browserConsoleErrors,
    merged,
    rawResults: results
  };
  const validation = validateResults(output);
  output.validation = validation;
  const outputPath = path.join(resultsRoot, "playback-sync-results.json");
  await fs.writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`);
  console.log(`[spike] wrote ${outputPath}`);
  console.log(JSON.stringify({ measurements: merged.measurements, scenarios: merged.scenarios, browserConsoleErrors, validation }, null, 2));
  printValidation(validation);
  process.exitCode = validation.ok ? 0 : 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
