import test from "node:test";
import vm from "node:vm";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { measure } from "./measure.mjs";

const captionsDirectory = dirname(fileURLToPath(import.meta.url));
const VIDEO = "synth000001";
const sourceKeys = [
  "status",
  "error_kind",
  "first_cue_latency_ms",
  "next_minute_cue_ready",
  "seek_timestamp_error_ms",
  "text_cue_count",
  "segment_count",
  "notes",
];

function config(overrides = {}) {
  return {
    caseId: "V01",
    videoId: VIDEO,
    browser: "chrome",
    browserVersion: "159.0",
    auth: "signed_in",
    tags: ["manual", "multi_language"],
    ...overrides,
  };
}

function probePayload(source) {
  return {
    case_id: "V01",
    browser: "chrome",
    browser_version: "159.0",
    auth: "signed_in",
    sources: { page: source },
  };
}

function readSource(overrides = {}) {
  return {
    status: "read",
    error_kind: "",
    first_cue_latency_ms: 120,
    next_minute_cue_ready: "yes",
    seek_timestamp_error_ms: 25,
    text_cue_count: 10,
    segment_count: 4,
    notes: "probe=page-console-v2",
    ...overrides,
  };
}

function snapshot(overrides = {}) {
  return {
    videoId: VIDEO,
    playabilityStatus: "OK",
    playabilityReason: "",
    tracks: [
      { languageCode: "en", kind: "", isTranslatable: true },
      { languageCode: "vi", kind: "", isTranslatable: true },
    ],
    translationLanguages: ["vi"],
    ...overrides,
  };
}

class FakePage {
  constructor({ playerSnapshot = snapshot(), probeResults = [] } = {}) {
    this.playerSnapshot = playerSnapshot;
    this.probeResults = [...probeResults];
    this.scripts = [];
    this.calls = [];
    this.finishCalls = [];
    this.watchOptions = null;
    this.cancelCount = 0;
  }

  async addScriptTag(options) {
    this.scripts.push(options.content);
  }

  async evaluate(fn, arg) {
    if (typeof fn === "string") {
      this.scripts.push(fn);
      return undefined;
    }
    this.calls.push({ name: fn.name, arg });
    if (fn.name === "readPlayerSnapshot") {
      return this.playerSnapshot;
    }
    if (fn.name === "runCaptionProbe") {
      if (!this.probeResults.length) {
        throw new Error("unexpected probe run");
      }
      const result = this.probeResults.shift();
      return typeof result === "function" ? result(arg, this) : result;
    }
    if (fn.name === "startCaptionServerWatch") {
      this.watchOptions = arg;
      return true;
    }
    if (fn.name === "finishCaptionServerWatch") {
      this.finishCalls.push(arg);
      const payload = structuredClone(arg.payload);
      if (payload.sources?.server?.status === "read") {
        payload.sources.server.next_minute_cue_ready = "yes";
        payload.sources.server.seek_timestamp_error_ms = 12;
      }
      return payload;
    }
    if (fn.name === "cancelCaptionServerWatch") {
      this.cancelCount += 1;
      return true;
    }
    throw new Error(`unexpected evaluate ${fn.name}`);
  }
}

async function makeDataset(t) {
  const directory = await mkdtemp(join(tmpdir(), "caption-dataset-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const rows = ["case_id,expected_track,tags,video_ref,notes"];
  for (let index = 1; index <= 15; index += 1) {
    const id = `synth000${String(index).padStart(3, "0")}`;
    rows.push(`V${String(index).padStart(2, "0")},${index === 15 ? "no" : "yes"},manual,${id},`);
  }
  await writeFile(join(directory, "videos.csv"), `${rows.join("\n")}\n`, "utf8");
  await writeFile(join(directory, "measurements.csv"), "case_id,browser,browser_version,auth,source,status,error_kind,first_cue_latency_ms,next_minute_cue_ready,seek_timestamp_error_ms,text_cue_count,segment_count,notes\n", "utf8");
  return directory;
}

async function installFakePython(t, mode) {
  const root = await mkdtemp(join(tmpdir(), "caption-python-"));
  const bin = join(root, "bin");
  const logPath = join(root, "calls.jsonl");
  await mkdir(bin);
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const mode = ${JSON.stringify(mode)};
const logPath = ${JSON.stringify(logPath)};
const page = JSON.parse(fs.readFileSync(args[2], "utf8"));
fs.appendFileSync(logPath, JSON.stringify({ args, pageSources: Object.keys(page.sources || {}) }) + "\\n");
if (mode === "exit") {
  console.error("fake server probe failure");
  process.exit(2);
}
const read = mode !== "noTiming" && mode !== "blocked";
const blocked = mode === "blocked";
const server = blocked ? {
  status: "track_error",
  error_kind: "429",
  notes: "yt-dlp=2026.12.06;track=en;kind=manual"
} : read ? {
  status: "read",
  first_cue_latency_ms: 800,
  next_minute_cue_ready: "",
  seek_timestamp_error_ms: "",
  text_cue_count: 10,
  segment_count: 4,
  notes: "yt-dlp=2026.12.06;track=en;kind=manual"
} : {
  status: "no_track",
  notes: "yt-dlp=2026.12.06;track=en;kind=manual"
};
const payload = {
  case_id: page.case_id,
  browser: page.browser,
  browser_version: page.browser_version,
  auth: page.auth,
  sources: { server }
};
if (read) {
  const timingPath = args[args.indexOf("--timing") + 1];
  fs.writeFileSync(timingPath, JSON.stringify({
    video: ${JSON.stringify(VIDEO)},
    started: 1000,
    ready: 1800,
    minutes: [1],
    target: null,
    payload
  }));
}
console.log(JSON.stringify(payload));
`;
  const executable = join(bin, "python3");
  await writeFile(executable, script, "utf8");
  await chmod(executable, 0o755);
  const previousPath = process.env.PATH;
  process.env.PATH = `${bin}:${previousPath}`;
  const restorePath = () => {
    process.env.PATH = previousPath;
  };
  t.after(() => {
    restorePath();
    return rm(root, { recursive: true, force: true });
  });
  return { logPath, restorePath };
}

async function installFakeYtDlp(t) {
  const root = await mkdtemp(join(tmpdir(), "caption-ytdlp-"));
  const bin = join(root, "bin");
  const logPath = join(root, "calls.jsonl");
  await mkdir(bin);
  const fixture = join(captionsDirectory, "..", "..", "extension", "test", "fixtures", "captions", "standard-10min.json3");
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(2);
if (args.includes("--version")) {
  console.log("2026.12.06");
} else {
  fs.appendFileSync(${JSON.stringify(logPath)}, JSON.stringify({ args }) + "\\n");
  const subLangs = args[args.indexOf("--sub-langs") + 1];
  const url = args[args.length - 1];
  const videoId = new URL(url).searchParams.get("v");
  fs.copyFileSync(${JSON.stringify(fixture)}, path.join(process.cwd(), "track." + subLangs + ".json3"));
  const requested = {};
  requested[subLangs] = { ext: "json3", url: "https://offline.invalid/timedtext?fmt=json3" };
  console.log(JSON.stringify({ id: videoId, requested_subtitles: requested }));
}
`;
  const executable = join(bin, "yt-dlp");
  await writeFile(executable, script, "utf8");
  await chmod(executable, 0o755);
  const previousPath = process.env.PATH;
  process.env.PATH = `${bin}:${previousPath}`;
  const restorePath = () => {
    process.env.PATH = previousPath;
  };
  t.after(() => {
    restorePath();
    return rm(root, { recursive: true, force: true });
  });
  return { logPath, restorePath };
}

async function readPythonCalls(logPath) {
  try {
    return (await readFile(logPath, "utf8")).trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
  } catch (error) {
    if (error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

async function assertImportCaseValid(directory, payload) {
  const path = join(directory, "payload-check.json");
  await writeFile(path, `${JSON.stringify(payload)}\n`, "utf8");
  execFileSync("python3", ["-c", `
import sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import captions_spike as gate
payload = gate.load_case_import(Path(sys.argv[3]))
gate.validate_case_import(payload)
videos, errors, _ = gate.parse_videos(gate.read_csv(Path(sys.argv[2]) / "videos.csv", gate.VIDEO_FIELDS))
assert not errors, errors
assert payload["case_id"] in videos
`, captionsDirectory, directory, path], { encoding: "utf8" });
}

function assertPayloadSchema(payload, expectedSources) {
  assert.deepEqual(Object.keys(payload).sort(), ["auth", "browser", "browser_version", "case_id", "sources"].sort());
  assert.deepEqual(Object.keys(payload.sources).sort(), [...expectedSources].sort());
  for (const name of expectedSources) {
    assert.deepEqual(Object.keys(payload.sources[name]).sort(), [...sourceKeys].sort());
  }
}

test("measure ghép page và server, tự chọn track, thử tlang vi và không tải file", async (t) => {
  const directory = await makeDataset(t);
  const fakePython = await installFakePython(t, "success");
  const page = new FakePage({
    probeResults: [
      (arg) => {
        assert.equal(arg.lang, "en");
        assert.equal(arg.kind, "manual");
        assert.equal(arg.measureSeek, true);
        assert.equal(arg.download, false);
        return probePayload(readSource());
      },
      (arg) => {
        assert.equal(arg.translationLanguage, "vi");
        assert.equal(arg.measureSeek, false);
        assert.equal(arg.download, false);
        return probePayload(readSource({ notes: "probe=page-console-v2;tlang=vi" }));
      },
    ],
  });

  const payload = await measure(page, directory, config());

  assertPayloadSchema(payload, ["page", "server"]);
  fakePython.restorePath();
  await assertImportCaseValid(directory, payload);
  assert.equal(payload.case_id, "V01");
  assert.equal(payload.browser, "chrome");
  assert.equal(payload.browser_version, "159.0");
  assert.equal(payload.auth, "signed_in");
  assert.equal(payload.sources.page.status, "read");
  assert.match(payload.sources.page.notes, /tlang_vi=read/);
  assert.equal(payload.sources.server.status, "read");
  assert.equal(payload.sources.server.next_minute_cue_ready, "yes");
  assert.equal(payload.sources.server.seek_timestamp_error_ms, 12);
  assert.equal(page.watchOptions.download, false);
  const evaluateOrder = page.calls.map((call) => call.name);
  assert.ok(evaluateOrder.indexOf("finishCaptionServerWatch") < evaluateOrder.lastIndexOf("runCaptionProbe"));
  assert.equal(page.finishCalls.length, 1);
  assert.equal(page.finishCalls[0].video, VIDEO);
  assert.ok(page.scripts[0].startsWith("window.__CAPTION_PROBE_AUTO_RUN__ = false;"));
  const calls = await readPythonCalls(fakePython.logPath);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].pageSources, ["page"]);
  assert.ok(calls[0].args.includes("--expect-video-id"));
  assert.ok(calls[0].args.includes(VIDEO));
  assert.deepEqual(calls[0].args.slice(calls[0].args.indexOf("--lang"), calls[0].args.indexOf("--lang") + 2), ["--lang", "en"]);
  assert.deepEqual(calls[0].args.slice(calls[0].args.indexOf("--kind"), calls[0].args.indexOf("--kind") + 2), ["--kind", "manual"]);
});

test("measure ghi tlang_vi=no_track khi player không có translation vi", async (t) => {
  const directory = await makeDataset(t);
  await installFakePython(t, "success");
  const page = new FakePage({
    playerSnapshot: snapshot({ translationLanguages: [] }),
    probeResults: [probePayload(readSource())],
  });

  const payload = await measure(page, directory, config());

  assert.match(payload.sources.page.notes, /tlang_vi=no_track/);
  assert.equal(page.calls.filter((call) => call.name === "runCaptionProbe").length, 1);
});

test("measure dừng trước server khi page bị 429", async (t) => {
  const directory = await makeDataset(t);
  const fakePython = await installFakePython(t, "success");
  const page = new FakePage({
    probeResults: [probePayload({
      status: "track_error",
      error_kind: "429",
      first_cue_latency_ms: "",
      next_minute_cue_ready: "",
      seek_timestamp_error_ms: "",
      text_cue_count: "",
      segment_count: "",
      notes: "probe=page-console-v2",
    })],
  });

  await assert.rejects(measure(page, directory, config()), (error) => {
    assert.equal(error.code, "access_blocked");
    assert.equal(error.source, "page");
    assert.equal(error.blockedBy, "429");
    assert.match(error.message, /nguồn page.*429/);
    return true;
  });
  assert.equal((await readPythonCalls(fakePython.logPath)).length, 0);
  assert.equal(page.watchOptions, null);
});

test("measure vẫn đo server khi page chỉ bị 403", async (t) => {
  const directory = await makeDataset(t);
  const fakePython = await installFakePython(t, "success");
  const page = new FakePage({
    probeResults: [probePayload({
      status: "track_error",
      error_kind: "403",
      first_cue_latency_ms: "",
      next_minute_cue_ready: "",
      seek_timestamp_error_ms: "",
      text_cue_count: "",
      segment_count: "",
      notes: "probe=page-console-v2",
    })],
  });

  const payload = await measure(page, directory, config());

  assertPayloadSchema(payload, ["page", "server"]);
  assert.equal(payload.sources.page.error_kind, "403");
  assert.equal(payload.sources.server.status, "read");
  assert.equal((await readPythonCalls(fakePython.logPath)).length, 1);
  assert.equal(page.finishCalls.length, 1);
});

test("measure thử tlang sau server và giữ hai nguồn khi tlang bị 403", async (t) => {
  const directory = await makeDataset(t);
  const fakePython = await installFakePython(t, "success");
  const page = new FakePage({
    probeResults: [
      probePayload(readSource()),
      probePayload({
        status: "track_error",
        error_kind: "403",
        first_cue_latency_ms: "",
        next_minute_cue_ready: "",
        seek_timestamp_error_ms: "",
        text_cue_count: "",
        segment_count: "",
        notes: "probe=page-console-v2;tlang=vi",
      }),
    ],
  });

  const payload = await measure(page, directory, config());

  assertPayloadSchema(payload, ["page", "server"]);
  assert.match(payload.sources.page.notes, /tlang_vi=track_error:403/);
  assert.equal(payload.sources.server.status, "read");
  assert.equal((await readPythonCalls(fakePython.logPath)).length, 1);
});

test("measure không biến probe chưa sẵn sàng thành no_track", async (t) => {
  const directory = await makeDataset(t);
  await installFakePython(t, "success");
  const page = new FakePage({
    probeResults: [probePayload({
      status: "",
      error_kind: "",
      first_cue_latency_ms: "",
      next_minute_cue_ready: "",
      seek_timestamp_error_ms: "",
      text_cue_count: "",
      segment_count: "",
      notes: "probe=page-console-v2;player_response_incomplete",
    })],
  });

  const payload = await measure(page, directory, config());

  assertPayloadSchema(payload, ["page", "server"]);
  assert.equal(payload.sources.page.status, "track_error");
  assert.equal(payload.sources.page.error_kind, "other");
  assert.notEqual(payload.sources.page.status, "no_track");
  assert.match(payload.sources.page.notes, /measure_incomplete/);
});

test("measure vẫn trả server no_track và đóng watcher khi không có timing", async (t) => {
  const directory = await makeDataset(t);
  await installFakePython(t, "noTiming");
  const page = new FakePage({
    playerSnapshot: snapshot({ translationLanguages: [] }),
    probeResults: [probePayload(readSource())],
  });

  const payload = await measure(page, directory, config());

  assertPayloadSchema(payload, ["page", "server"]);
  assert.equal(payload.sources.server.status, "no_track");
  assert.equal(payload.sources.server.error_kind, "");
  assert.equal(page.finishCalls.length, 1);
  assert.equal(page.finishCalls[0].target, null);
});

test("measure từ chối sai video trước khi chạy probe hoặc server", async (t) => {
  const directory = await makeDataset(t);
  const fakePython = await installFakePython(t, "success");
  const page = new FakePage({ playerSnapshot: snapshot({ videoId: "other000000" }) });

  await assert.rejects(measure(page, directory, config()), /video_mismatch/);

  assert.equal(page.scripts.length, 0);
  assert.equal((await readPythonCalls(fakePython.logPath)).length, 0);
});

test("measure hủy watcher khi server_probe thoát lỗi", async (t) => {
  const directory = await makeDataset(t);
  await installFakePython(t, "exit");
  const page = new FakePage({
    playerSnapshot: snapshot({ translationLanguages: [] }),
    probeResults: [probePayload(readSource())],
  });

  await assert.rejects(measure(page, directory, config()), /server_probe_exit_2/);

  assert.equal(page.cancelCount, 1);
  assert.equal(page.finishCalls.length, 0);
});

test("caption probe expose watch automation và tắt download khi được yêu cầu", async () => {
  const player = {
    getPlayerResponse() {
      return {
        videoDetails: { videoId: VIDEO },
        playabilityStatus: { status: "OK" },
      };
    },
    getCurrentTime() {
      return 0;
    },
  };
  let downloadClicks = 0;
  const document = {
    getElementById(id) {
      return id === "movie_player" ? player : null;
    },
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
    createElement() {
      return {
        style: {},
        click() {
          downloadClicks += 1;
        },
        remove() {},
      };
    },
    body: { appendChild() {} },
  };
  const window = {
    window: null,
    document,
    navigator: { userAgent: "Chrome/159" },
    location: { href: "https://youtube.test/watch" },
    console: { info() {}, warn() {} },
    performance,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    TextEncoder,
    TextDecoder,
  };
  window.window = window;
  const context = vm.createContext(window);
  const probeSource = await readFile(join(captionsDirectory, "probe", "caption-probe.js"), "utf8");
  vm.runInContext(probeSource, context);

  assert.equal(typeof window.__startCaptionServerWatch, "function");
  assert.equal(typeof window.__finishCaptionServerWatch, "function");
  assert.equal(window.__startCaptionServerWatch({ download: false, timeoutMs: 5000 }), true);
  const payload = { case_id: "V01", sources: { server: { status: "no_track" } } };
  const finished = await window.__finishCaptionServerWatch({
    video: VIDEO,
    started: 0,
    ready: 0,
    minutes: [],
    target: null,
    payload,
  });
  assert.equal(finished, payload);
  assert.equal(downloadClicks, 0);
});

test("measure chạy server_probe thật với yt-dlp offline và chọn ASR -orig", async (t) => {
  const directory = await makeDataset(t);
  const fakeYtDlp = await installFakeYtDlp(t);
  const page = new FakePage({
    playerSnapshot: snapshot({
      tracks: [{ languageCode: "en", kind: "asr", isTranslatable: true }],
      translationLanguages: [],
    }),
    probeResults: [probePayload(readSource())],
  });

  const payload = await measure(page, directory, config({ tags: ["asr"] }));

  assertPayloadSchema(payload, ["page", "server"]);
  fakeYtDlp.restorePath();
  await assertImportCaseValid(directory, payload);
  assert.equal(payload.sources.server.status, "read");
  assert.equal(payload.sources.server.text_cue_count, 195);
  assert.match(payload.sources.server.notes, /server_track=en-orig/);
  assert.match(payload.sources.server.notes, /yt-dlp=2026\.12\.06/);
  const calls = await readPythonCalls(fakeYtDlp.logPath);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].args.slice(calls[0].args.indexOf("--sub-langs"), calls[0].args.indexOf("--sub-langs") + 2), ["--sub-langs", "en-orig"]);
  assert.ok(calls[0].args.includes("--write-auto-subs"));
  assert.match(payload.sources.page.notes, /tlang_vi=no_track/);
});

test("measure giữ hai nguồn khi probe tlang phụ bị lỗi hạ tầng", async (t) => {
  const directory = await makeDataset(t);
  await installFakePython(t, "success");
  const page = new FakePage({
    probeResults: [
      probePayload(readSource()),
      () => {
        throw new Error("execution context destroyed");
      },
    ],
  });

  const payload = await measure(page, directory, config());

  assertPayloadSchema(payload, ["page", "server"]);
  assert.equal(payload.sources.server.status, "read");
  assert.match(payload.sources.page.notes, /tlang_vi=track_error:incomplete/);
});

test("measure ưu tiên track vi đúng kind khi case có tag has_vi", async (t) => {
  const directory = await makeDataset(t);
  const fakePython = await installFakePython(t, "success");
  const page = new FakePage({
    probeResults: [
      (arg) => {
        assert.equal(arg.lang, "vi");
        assert.equal(arg.kind, "manual");
        return probePayload(readSource());
      },
    ],
  });

  const payload = await measure(page, directory, config({ tags: ["manual", "has_vi"] }));

  assertPayloadSchema(payload, ["page", "server"]);
  assert.match(payload.sources.page.notes, /tlang_vi=not_applicable/);
  const calls = await readPythonCalls(fakePython.logPath);
  assert.deepEqual(calls[0].args.slice(calls[0].args.indexOf("--lang"), calls[0].args.indexOf("--lang") + 2), ["--lang", "vi"]);
});

test("measure dừng trước server khi page bị bot block", async (t) => {
  const directory = await makeDataset(t);
  const fakePython = await installFakePython(t, "success");
  const page = new FakePage({
    probeResults: [probePayload({
      status: "track_error",
      error_kind: "other",
      first_cue_latency_ms: "",
      next_minute_cue_ready: "",
      seek_timestamp_error_ms: "",
      text_cue_count: "",
      segment_count: "",
      notes: "probe=page-console-v2;blocked=bot",
    })],
  });

  await assert.rejects(measure(page, directory, config()), (error) => {
    assert.equal(error.code, "access_blocked");
    assert.equal(error.source, "page");
    assert.equal(error.blockedBy, "bot");
    assert.match(error.message, /nguồn page.*bot-check/);
    return true;
  });
  assert.equal((await readPythonCalls(fakePython.logPath)).length, 0);
  assert.equal(page.watchOptions, null);
});

test("measure không chạy tlang sau khi server bị 429", async (t) => {
  const directory = await makeDataset(t);
  const fakePython = await installFakePython(t, "blocked");
  const page = new FakePage({
    probeResults: [probePayload(readSource())],
  });

  const payload = await measure(page, directory, config());

  assertPayloadSchema(payload, ["page", "server"]);
  assert.equal(payload.sources.server.error_kind, "429");
  assert.doesNotMatch(payload.sources.page.notes, /tlang_vi=/);
  assert.equal(page.calls.filter((call) => call.name === "runCaptionProbe").length, 1);
  assert.equal((await readPythonCalls(fakePython.logPath)).length, 1);
});

