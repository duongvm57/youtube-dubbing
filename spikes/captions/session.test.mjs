import test from "node:test";
import assert from "node:assert/strict";
import { openSession } from "./session.mjs";

const CHROME_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.1 Safari/537.36";
const EDGE_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.1 Safari/537.36 Edg/142.0.1";
const ID_A = "abcdefghijk";
const ID_B = "lmnopqrstuv";
const ID_OTHER = "zzzzzzzzzzz";
const ENDPOINT = "http://127.0.0.1:9222";

class FakeAnchor {
  constructor(env) {
    this.env = env;
    this.style = {};
    this.attributes = new Map();
    this.textContent = "";
    this.href = "";
  }
  setAttribute(name, value) {
    this.attributes.set(name, value);
  }
  click() {
    this.env.clickAnchor(this);
  }
  remove() {
    if (this.env.anchor === this) {
      this.env.anchor = null;
    }
  }
}

class FakePlayer {
  constructor(env) {
    this.env = env;
    this.classList = {
      contains: (name) => name === "ad-showing" && this.env.adShowing,
    };
  }
  getPlayerResponse() {
    if (!this.env.playerExists) {
      return null;
    }
    return {
      videoDetails: { videoId: this.env.playerVideoId },
      playabilityStatus: { status: this.env.playabilityStatus },
    };
  }
  getCurrentTime() {
    return 0;
  }
}

class FakeEnvironment {
  constructor(options = {}) {
    this.loggedIn = options.loggedIn ?? false;
    this.version = options.version || "142.0.7444.33";
    this.userAgent = options.userAgent || CHROME_UA;
    this.fullNavigations = 0;
    this.pushStateCalls = 0;
    this.trustedClicks = 0;
    this.anchorClicks = 0;
    this.skipClicks = 0;
    this.logs = [];
    this.anchor = null;
    this.playerExists = false;
    this.playerVideoId = "";
    this.playabilityStatus = "";
    this.hasVideoElement = false;
    this.adShowing = false;
    this.skipAdAvailable = options.skipAdAvailable ?? false;
    this.spaClickMode = options.spaClickMode || "none";
    this.popstateHandles = options.popstateHandles ?? false;
    this.shortsRedirectIds = new Set(options.shortsRedirectIds || []);
    this.wrongVideoIds = new Set(options.wrongVideoIds || []);
    this.blockedVideos = new Map(options.blockedVideos || []);
    this.adVideos = new Set(options.adVideos || []);
    this.interstitialVideos = new Set(options.interstitialVideos || []);
    this.listeners = new Map();
    this.location = new URL(options.initialUrl || "about:blank");
    const loginData = {};
    Object.defineProperty(loginData, "LOGGED_IN", { get: () => this.loggedIn });
    this.window = {
      navigator: {
        userAgent: this.userAgent,
        ...(options.brands ? { userAgentData: { brands: options.brands } } : {}),
      },
      ytcfg: { data_: loginData },
      location: this.location,
      history: {
        state: null,
        pushState: (state, unused, path) => {
          this.pushStateCalls += 1;
          this.window.history.state = state;
          this.setLocation(path, { spa: true });
        },
      },
      addEventListener: (type, listener) => {
        if (!this.listeners.has(type)) {
          this.listeners.set(type, []);
        }
        this.listeners.get(type).push(listener);
      },
      dispatchEvent: (event) => {
        for (const listener of this.listeners.get(event.type) || []) {
          listener(event);
        }
        if (event.type === "popstate" && this.popstateHandles) {
          this.completeSpaNavigation();
        }
        return true;
      },
    };
    this.player = new FakePlayer(this);
    this.skipButton = {
      click: () => {
        this.skipClicks += 1;
        this.adShowing = false;
      },
    };
    this.document = {
      body: { appendChild: (node) => { this.anchor = node; } },
      documentElement: { appendChild: (node) => { this.anchor = node; } },
      createElement: () => new FakeAnchor(this),
      getElementById: (id) => id === "movie_player" && this.playerExists ? this.player : null,
      querySelector: (selector) => this.querySelector(selector),
    };
    this.page = new FakePage(this);
    this.context = {
      pages: () => this.pages,
      newPage: async () => {
        const page = new FakePage(this);
        this.pages.push(page);
        return page;
      },
    };
    this.pages = options.noInitialPage ? [] : [this.page];
    this.browser = {
      contexts: () => [this.context],
      version: () => this.version,
      closeCount: 0,
      close: async () => {
        this.browser.closeCount += 1;
      },
    };
  }
  querySelector(selector) {
    const parts = selector.split(",").map((part) => part.trim());
    if (parts.includes("[data-dubflow-spa-nav]")) {
      return this.anchor;
    }
    if (parts.includes(".ad-showing") && this.adShowing) {
      return {};
    }
    if (parts.some((part) => part.includes("skip")) && this.skipAdAvailable) {
      return this.skipButton;
    }
    if ((parts.includes("#movie_player video") || parts.includes(".html5-video-player video")) && this.hasVideoElement) {
      return {};
    }
    return null;
  }
  emitEvent(type) {
    for (const listener of this.listeners.get(type) || []) {
      listener({ type });
    }
  }
  setLocation(input, { spa = false } = {}) {
    const next = new URL(input, this.location.href);
    this.location = next;
    this.window.location = next;
    if (!spa) {
      this.fullNavigations += 1;
      delete this.window.__dubflowMeasureSession;
    }
  }
  videoIdFromLocation() {
    if (this.location.pathname === "/watch") {
      return this.location.searchParams.get("v") || "";
    }
    const parts = this.location.pathname.split("/").filter(Boolean);
    if (parts.length >= 2 && ["shorts", "embed", "live", "v"].includes(parts[0])) {
      return parts[1];
    }
    return "";
  }
  loadVideoForLocation() {
    let videoId = this.videoIdFromLocation();
    if (videoId && this.shortsRedirectIds.has(videoId) && this.location.pathname === "/watch") {
      this.setLocation(`https://www.youtube.com/shorts/${videoId}`, { spa: true });
    }
    videoId = this.videoIdFromLocation();
    if (!videoId || !this.location.hostname.endsWith("youtube.com")) {
      this.playerExists = false;
      this.playerVideoId = "";
      this.playabilityStatus = "";
      this.hasVideoElement = false;
      this.adShowing = false;
      return;
    }
    if (this.interstitialVideos.has(videoId)) {
      this.setLocation("https://www.youtube.com/sorry/index", { spa: true });
      this.playerExists = false;
      this.playerVideoId = "";
      this.playabilityStatus = "";
      this.hasVideoElement = false;
      this.adShowing = false;
      return;
    }
    this.playerExists = true;
    this.playerVideoId = this.wrongVideoIds.has(videoId) ? ID_OTHER : videoId;
    this.playabilityStatus = this.blockedVideos.get(videoId) || "OK";
    this.hasVideoElement = true;
    this.adShowing = this.adVideos.has(videoId);
  }
  navigate(input, { spa = false, load = true, emitStart = false } = {}) {
    if (emitStart) {
      this.emitEvent("yt-navigate-start");
    }
    this.setLocation(input, { spa });
    if (load) {
      this.loadVideoForLocation();
    }
  }
  completeSpaNavigation() {
    this.emitEvent("yt-navigate-start");
    this.loadVideoForLocation();
  }
  clickAnchor(anchor) {
    this.anchorClicks += 1;
    if (this.spaClickMode === "router") {
      this.navigate(anchor.href, { spa: true, load: true, emitStart: true });
    } else if (this.spaClickMode === "full") {
      this.navigate(anchor.href, { spa: false, load: true });
    }
  }
}

class FakePage {
  constructor(env) {
    this.env = env;
    this.closed = false;
  }
  url() {
    return this.env.location.href;
  }
  isClosed() {
    return this.closed;
  }
  async goto(url) {
    if (this.closed) {
      throw new Error("closed");
    }
    this.env.navigate(url, { spa: false, load: true });
    return { status: () => 200 };
  }
  async click(selector) {
    if (selector !== '[data-dubflow-spa-nav="1"]' || !this.env.anchor) {
      throw new Error("no fake target");
    }
    this.env.trustedClicks += 1;
    this.env.anchor.click();
  }
  async evaluate(fn, arg) {
    const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, "window");
    const hadDocument = Object.prototype.hasOwnProperty.call(globalThis, "document");
    const oldWindow = globalThis.window;
    const oldDocument = globalThis.document;
    globalThis.window = this.env.window;
    globalThis.document = this.env.document;
    try {
      return await fn(arg);
    } finally {
      if (hadWindow) {
        globalThis.window = oldWindow;
      } else {
        delete globalThis.window;
      }
      if (hadDocument) {
        globalThis.document = oldDocument;
      } else {
        delete globalThis.document;
      }
    }
  }
  async close() {
    this.closed = true;
  }
}

function makeEnv(options) {
  return new FakeEnvironment(options);
}

function testOptions(env, extra = {}) {
  const { timeouts: overrideTimeouts, ...rest } = extra;
  return {
    connectOverCDP: async (endpoint, connectOptions) => {
      env.connectedEndpoint = endpoint;
      env.connectOptions = connectOptions;
      return env.browser;
    },
    log: (message) => env.logs.push(message),
    ...rest,
    timeouts: {
      pollMs: 1,
      adPollMs: 1,
      authStateTimeoutMs: 40,
      authWaitTimeoutMs: 60,
      navigationTimeoutMs: 30,
      playerTimeoutMs: 25,
      adTimeoutMs: 25,
      spaClickTimeoutMs: 5,
      spaSettleMs: 1,
      ...(overrideTimeouts || {}),
    },
  };
}

function openFake(env, browser = "chrome", auth = "signed_out", extra = {}) {
  return openSession(ENDPOINT, browser, auth, testOptions(env, extra));
}

async function rejectCode(promise, code) {
  const error = await promise.then(() => null, (reason) => reason);
  assert.equal(error?.code, code);
  return error;
}

test("validate endpoint loopback trước khi kết nối", async () => {
  let called = false;
  const connectOverCDP = async () => {
    called = true;
    throw new Error("không được gọi");
  };
  for (const endpoint of ["https://127.0.0.1:9222", "http://example.com:9222", "http://127.0.0.1:9222/json", "not-a-url"]) {
    await rejectCode(openSession(endpoint, "chrome", "signed_out", { connectOverCDP }), "invalid_endpoint");
  }
  assert.equal(called, false);
});

test("lỗi kết nối được che URL và chi tiết nhạy cảm", async () => {
  const error = await rejectCode(openSession(ENDPOINT, "chrome", "signed_out", {
    connectOverCDP: async () => {
      throw new Error("https://www.youtube.com/watch?v=secret&sig=secret");
    },
  }), "connect_failed");
  assert.doesNotMatch(error.message, /https?:|youtube\.com|sig=|secret/);
});

test("mở phiên chrome signed_out, lấy full version và close idempotent", async () => {
  const env = makeEnv();
  const session = await openFake(env);
  assert.equal(session.version, "142.0.7444.33");
  assert.equal(typeof session.visit, "function");
  assert.equal(env.location.hostname, "www.youtube.com");
  assert.equal(env.browser.closeCount, 0);
  assert.equal(env.connectedEndpoint, ENDPOINT);
  assert.equal(env.connectOptions.noDefaults, true);
  await session.close();
  await session.close();
  assert.equal(env.browser.closeCount, 1);
});

test("close đóng tab do phiên tự tạo", async () => {
  const env = makeEnv({ noInitialPage: true });
  const session = await openFake(env);
  assert.equal(env.pages.length, 1);
  await session.close();
  assert.equal(env.pages[0].closed, true);
  assert.equal(env.browser.closeCount, 1);
});

test("xác minh đúng edge và từ chối chrome khi UA là edge", async () => {
  const edge = makeEnv({ userAgent: EDGE_UA, version: "142.0.1111.22" });
  const edgeSession = await openFake(edge, "edge");
  assert.equal(edgeSession.version, "142.0.1111.22");
  await edgeSession.close();

  const mismatched = makeEnv({ userAgent: EDGE_UA, version: "142.0.1111.22" });
  const error = await rejectCode(openFake(mismatched, "chrome"), "browser_mismatch");
  assert.doesNotMatch(error.message, /https?:|youtube\.com/);
  assert.equal(mismatched.browser.closeCount, 1);
});

test("version thiếu thành phần bị từ chối thay vì ghi major version", async () => {
  const env = makeEnv({ version: "142.0.0" });
  await rejectCode(openFake(env), "version_unavailable");
  assert.equal(env.browser.closeCount, 1);
});

test("Chromium không có brand Google Chrome bị từ chối khi yêu cầu chrome", async () => {
  const env = makeEnv({
    brands: [
      { brand: "Chromium", version: "142" },
      { brand: "Not_A Brand", version: "24" },
    ],
  });
  await rejectCode(openFake(env), "browser_mismatch");
  assert.equal(env.browser.closeCount, 1);
});

test("signed_in tự chờ người đăng nhập và log tiếng Việt không URL", async () => {
  const env = makeEnv({ loggedIn: false });
  setTimeout(() => {
    env.loggedIn = true;
  }, 5);
  const session = await openFake(env, "chrome", "signed_in");
  assert.equal(env.loggedIn, true);
  assert.equal(env.logs.length, 1);
  assert.match(env.logs[0], /đăng nhập YouTube/);
  assert.doesNotMatch(env.logs[0], /https?:|youtube\.com\/|watch\?v=/);
  await session.close();
});

test("signed_out từ chối browser đang đăng nhập", async () => {
  const env = makeEnv({ loggedIn: true });
  const error = await rejectCode(openFake(env), "auth_mismatch");
  assert.doesNotMatch(error.message, /https?:|youtube\.com/);
  assert.equal(env.browser.closeCount, 1);
});

test("visit không SPA mở watch và chấp nhận redirect shorts đúng video", async () => {
  const env = makeEnv({ shortsRedirectIds: [ID_A] });
  const session = await openFake(env);
  await session.visit(ID_A, false);
  assert.equal(env.location.pathname, `/shorts/${ID_A}`);
  assert.equal(env.playerVideoId, ID_A);
  assert.equal(env.playabilityStatus, "OK");
  await session.close();
});

test("visit SPA ưu tiên popstate giữ cùng document và không click anchor", async () => {
  const env = makeEnv({ spaClickMode: "none", popstateHandles: true });
  const session = await openFake(env);
  await session.visit(ID_A, false);
  const fullNavigations = env.fullNavigations;
  await session.visit(ID_B, true);
  assert.equal(env.playerVideoId, ID_B);
  assert.equal(env.fullNavigations, fullNavigations);
  assert.equal(env.pushStateCalls, 1);
  assert.equal(env.trustedClicks, 0);
  assert.equal(env.window.__dubflowMeasureSession.navigateStartCount, 1);
  await session.close();
});

test("visit SPA chỉ fallback click router khi popstate không xử lý điều hướng", async () => {
  const env = makeEnv({ spaClickMode: "router", popstateHandles: false });
  const session = await openFake(env);
  await session.visit(ID_A, false);
  const fullNavigations = env.fullNavigations;
  await session.visit(ID_B, true);
  assert.equal(env.playerVideoId, ID_B);
  assert.equal(env.fullNavigations, fullNavigations);
  assert.equal(env.pushStateCalls, 1);
  assert.equal(env.trustedClicks, 1);
  assert.equal(env.window.__dubflowMeasureSession.navigateStartCount, 1);
  await session.close();
});

test("visit SPA từ chối đo khi điều hướng thay document", async () => {
  const env = makeEnv({ spaClickMode: "full" });
  const session = await openFake(env);
  await session.visit(ID_A, false);
  await rejectCode(session.visit(ID_B, true), "spa_document_replaced");
  await session.close();
});

test("playability không OK trả video_blocked có mã trạng thái", async () => {
  const env = makeEnv({ blockedVideos: [[ID_A, "ERROR"]] });
  const session = await openFake(env);
  const error = await rejectCode(session.visit(ID_A, false), "video_blocked");
  assert.equal(error.details.playabilityStatus, "ERROR");
  assert.doesNotMatch(error.message, /https?:|youtube\.com\/|watch\?v=/);
  await session.close();
});

test("trang bot-check trả page_blocked thay vì timeout mơ hồ", async () => {
  const env = makeEnv({ interstitialVideos: [ID_A] });
  const session = await openFake(env);
  const error = await rejectCode(session.visit(ID_A, false), "page_blocked");
  assert.equal(error.details.blockKind, "bot_check");
  assert.doesNotMatch(error.message, /https?:|youtube\.com\/|watch\?v=/);
  await session.close();
});

test("player sai video trả wrong_video thay vì để probe đo", async () => {
  const env = makeEnv({ wrongVideoIds: [ID_A] });
  const session = await openFake(env, "chrome", "signed_out", { timeouts: { playerTimeoutMs: 8 } });
  await rejectCode(session.visit(ID_A, false), "wrong_video");
  assert.equal(env.playerVideoId, ID_OTHER);
  await session.close();
});

test("visit bỏ qua quảng cáo được trước khi resolve", async () => {
  const env = makeEnv({ adVideos: [ID_A], skipAdAvailable: true });
  const session = await openFake(env);
  await session.visit(ID_A, false);
  assert.equal(env.skipClicks, 1);
  assert.equal(env.adShowing, false);
  assert.equal(env.logs.length, 1);
  assert.match(env.logs[0], /quảng cáo/);
  assert.doesNotMatch(env.logs[0], /https?:|youtube\.com\/|watch\?v=/);
  await session.close();
});

test("kiểm auth mỗi visit và không nạp video khi signed_out bị sai", async () => {
  const env = makeEnv({ loggedIn: false });
  const session = await openFake(env);
  env.loggedIn = true;
  await rejectCode(session.visit(ID_A, false), "auth_mismatch");
  assert.equal(env.playerVideoId, "");
  await session.close();
});

test("validate videoId và spa tại biên public", async () => {
  const env = makeEnv();
  const session = await openFake(env);
  await rejectCode(session.visit("not-an-id", false), "invalid_video_id");
  await rejectCode(session.visit(ID_A, "yes"), "invalid_spa");
  await session.close();
});
