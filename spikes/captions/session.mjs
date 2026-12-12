const PLAYWRIGHT_MODULE = "../../.agents/skills/verify/node_modules/playwright/index.mjs";

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOME = "https://www.youtube.com/";
const YOUTUBE_WATCH = "https://www.youtube.com/watch?v=";
const SPA_LINK_SELECTOR = '[data-dubflow-spa-nav="1"]';
const AD_SKIP_SELECTOR = ".ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button";

const DEFAULT_TIMEOUTS = Object.freeze({
  connectTimeoutMs: 10_000,
  authStateTimeoutMs: 15_000,
  authWaitTimeoutMs: 10 * 60_000,
  navigationTimeoutMs: 30_000,
  playerTimeoutMs: 45_000,
  adTimeoutMs: 120_000,
  pollMs: 250,
  adPollMs: 500,
  spaClickTimeoutMs: 1_500,
  spaSettleMs: 750,
});

export class SessionError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = "SessionError";
    this.code = code;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

function invalidInput(code, message) {
  throw new SessionError(code, message);
}

function normalizeEndpoint(endpoint) {
  if (typeof endpoint !== "string" || !endpoint.trim()) {
    invalidInput("invalid_endpoint", "Endpoint CDP phải là một URL HTTP loopback.");
  }
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    invalidInput("invalid_endpoint", "Endpoint CDP phải là một URL HTTP loopback.");
  }
  const hostname = url.hostname.replace(/\.$/, "").toLowerCase();
  const ipv4 = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  const loopbackIpv4 = ipv4 && Number(ipv4[1]) === 127 &&
    ipv4.slice(1).every((part) => Number(part) <= 255);
  const loopback = hostname === "localhost" || hostname === "::1" || hostname === "[::1]" || loopbackIpv4;
  if (
    url.protocol !== "http:" ||
    !loopback ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    invalidInput("invalid_endpoint", "Endpoint CDP phải là URL HTTP loopback không kèm credential, đường dẫn, query hay fragment.");
  }
  return url.origin;
}

function requireChoice(value, choices, code, message) {
  if (!choices.includes(value)) {
    invalidInput(code, message);
  }
  return value;
}

function requireVideoId(videoId) {
  if (typeof videoId !== "string" || !VIDEO_ID.test(videoId)) {
    invalidInput("invalid_video_id", "videoId phải là ID YouTube gồm 11 ký tự hợp lệ.");
  }
  return videoId;
}

function detectBrowser(identity) {
  const brands = Array.isArray(identity?.brands) ? identity.brands : [];
  if (brands.length) {
    if (brands.some((entry) => entry?.brand === "Microsoft Edge")) {
      return { browser: "edge", major: String(brands.find((entry) => entry?.brand === "Microsoft Edge")?.version || "").split(".")[0] };
    }
    if (brands.some((entry) => entry?.brand === "Google Chrome")) {
      return { browser: "chrome", major: String(brands.find((entry) => entry?.brand === "Google Chrome")?.version || "").split(".")[0] };
    }
    return { browser: "", major: "" };
  }
  const userAgent = String(identity?.userAgent || "");
  const edge = userAgent.match(/Edg(?:e|A|iOS)?\/(\d+(?:\.\d+)*)/);
  if (edge) {
    return { browser: "edge", major: edge[1].split(".")[0] };
  }
  const chrome = userAgent.match(/Chrome\/(\d+(?:\.\d+)*)/);
  if (chrome) {
    return { browser: "chrome", major: chrome[1].split(".")[0] };
  }
  return { browser: "", major: "" };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isYoutubeUrl(value) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return hostname === "youtube.com" || hostname.endsWith(".youtube.com");
  } catch {
    return false;
  }
}

function readPageState() {
  const safe = (fn, fallback) => {
    try {
      return fn();
    } catch {
      return fallback;
    }
  };
  const player = document.getElementById("movie_player") || document.querySelector(".html5-video-player");
  const response = safe(
    () => player && typeof player.getPlayerResponse === "function" ? player.getPlayerResponse() : null,
    null,
  );
  const rawLoggedIn = safe(() => window.ytcfg?.data_?.LOGGED_IN, null);
  const marker = safe(() => window.__dubflowMeasureSession, null);
  const locationVideoId = safe(() => {
    const path = window.location.pathname;
    if (path === "/watch") {
      return new URLSearchParams(window.location.search).get("v") || "";
    }
    const parts = path.split("/").filter(Boolean);
    if (parts.length >= 2 && ["shorts", "embed", "live", "v"].includes(parts[0])) {
      return parts[1];
    }
    return "";
  }, "");
  const skipButton = document.querySelector(
    ".ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button",
  );
  const host = safe(() => window.location.hostname.toLowerCase(), "");
  const pathName = safe(() => window.location.pathname, "");
  return {
    host,
    pageBlockKind: host === "consent.youtube.com" ? "consent" : pathName.startsWith("/sorry") ? "bot_check" : "",
    locationVideoId,
    loggedIn: rawLoggedIn === true ? true : rawLoggedIn === false ? false : null,
    marker: Boolean(marker),
    navigateStartCount: marker?.navigateStartCount || 0,
    navigateFinishCount: marker?.navigateFinishCount || 0,
    playerVideoId: safe(() => response?.videoDetails?.videoId || "", ""),
    playabilityStatus: safe(() => response?.playabilityStatus?.status || "", ""),
    hasPlayerApi: Boolean(
      player &&
      typeof player.getPlayerResponse === "function" &&
      typeof player.getCurrentTime === "function"
    ),
    hasVideoElement: Boolean(document.querySelector("#movie_player video, .html5-video-player video")),
    adShowing: Boolean(document.querySelector(".ad-showing") || safe(() => player?.classList?.contains("ad-showing"), false)),
    skipAdAvailable: Boolean(skipButton),
  };
}

function installSpaObserver() {
  let marker = window.__dubflowMeasureSession;
  if (!marker) {
    marker = { navigateStartCount: 0, navigateFinishCount: 0 };
    Object.defineProperty(window, "__dubflowMeasureSession", {
      value: marker,
      configurable: true,
      writable: true,
    });
    window.addEventListener("yt-navigate-start", () => {
      marker.navigateStartCount += 1;
    });
    window.addEventListener("yt-navigate-finish", () => {
      marker.navigateFinishCount += 1;
    });
  }
  return true;
}

function installSpaLink(path) {
  document.querySelector("[data-dubflow-spa-nav]")?.remove();
  const link = document.createElement("a");
  link.setAttribute("data-dubflow-spa-nav", "1");
  link.href = path;
  link.textContent = ".";
  link.style.cssText = "display:block;position:fixed;left:0;top:0;width:4px;height:4px;padding:0;margin:0;opacity:0.01;z-index:2147483647;";
  (document.querySelector("ytd-app") || document.body || document.documentElement).appendChild(link);
  return true;
}

function removeSpaLink() {
  document.querySelector("[data-dubflow-spa-nav]")?.remove();
  return true;
}

function pushSpaState(path) {
  window.history.pushState({}, "", path);
  let event;
  try {
    event = new PopStateEvent("popstate", { state: window.history.state });
  } catch {
    event = new Event("popstate");
  }
  window.dispatchEvent(event);
  return true;
}

function clickSkipAdButton() {
  const button = document.querySelector(
    ".ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button",
  );
  if (button) {
    button.click();
  }
  return Boolean(button);
}

function browserIdentityInPage() {
  return {
    userAgent: window.navigator.userAgent,
    brands: window.navigator.userAgentData?.brands?.map((entry) => ({
      brand: entry.brand,
      version: entry.version,
    })) || [],
  };
}

function sessionError(error, code, message) {
  if (error instanceof SessionError) {
    return error;
  }
  return new SessionError(code, message);
}

async function evaluatePage(page, fn, arg) {
  try {
    return await page.evaluate(fn, arg);
  } catch (error) {
    throw sessionError(error, "page_eval_failed", "Không đọc được trạng thái trang YouTube.");
  }
}

async function gotoPage(page, url, timeoutMs) {
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
  } catch (error) {
    throw sessionError(error, "navigation_failed", "Không điều hướng được tab YouTube.");
  }
}

export async function openSession(endpoint, browser, auth, options = {}) {
  const expectedBrowser = requireChoice(browser, ["chrome", "edge"], "invalid_browser", "browser phải là chrome hoặc edge.");
  const expectedAuth = requireChoice(auth, ["signed_out", "signed_in"], "invalid_auth", "auth phải là signed_out hoặc signed_in.");
  const endpointUrl = normalizeEndpoint(endpoint);
  const timeouts = { ...DEFAULT_TIMEOUTS, ...(options.timeouts || {}) };
  const log = typeof options.log === "function" ? options.log : (message) => console.log(message);
  const connectOverCdp = options.connectOverCDP ||
    (async (url, connectOptions) => {
      const { chromium } = await import(PLAYWRIGHT_MODULE);
      return chromium.connectOverCDP(url, connectOptions);
    });

  let cdpBrowser;
  try {
    cdpBrowser = await connectOverCdp(endpointUrl, { timeout: timeouts.connectTimeoutMs, noDefaults: true });
  } catch (error) {
    throw sessionError(error, "connect_failed", "Không kết nối được browser qua CDP loopback.");
  }

  let page;
  let ownsPage = false;
  let closed = false;

  const close = async () => {
    if (closed) {
      return;
    }
    closed = true;
    if (ownsPage && page) {
      try {
        await page.close();
      } catch {
      }
    }
    try {
      await cdpBrowser.close();
    } catch {
    }
  };

  try {
    const contexts = typeof cdpBrowser.contexts === "function" ? cdpBrowser.contexts() : [];
    const context = contexts[0];
    if (!context) {
      throw new SessionError("context_missing", "Browser CDP không có default context để giữ trạng thái đăng nhập.");
    }
    const pages = typeof context.pages === "function" ? context.pages() : [];
    page = pages.find((candidate) => isYoutubeUrl(candidate.url())) || pages[0];
    if (!page) {
      if (typeof context.newPage !== "function") {
        throw new SessionError("page_missing", "Browser CDP không có tab dùng được cho YouTube.");
      }
      try {
        page = await context.newPage();
      } catch (error) {
        throw sessionError(error, "page_missing", "Không mở được tab YouTube trong browser CDP.");
      }
      ownsPage = true;
    }

    const version = typeof cdpBrowser.version === "function" ? cdpBrowser.version() : "";
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(version)) {
      throw new SessionError("version_unavailable", "Không lấy được full version của browser qua CDP.");
    }
    const identity = await evaluatePage(page, browserIdentityInPage);
    const actual = detectBrowser(identity);
    if (actual.browser !== expectedBrowser) {
      throw new SessionError("browser_mismatch", "Browser kết nối qua CDP không khớp loại browser được yêu cầu.");
    }
    if (actual.major && version.split(".")[0] !== actual.major) {
      throw new SessionError("browser_mismatch", "Major version của browser không khớp User-Agent.");
    }

    if (!isYoutubeUrl(page.url())) {
      await gotoPage(page, YOUTUBE_HOME, timeouts.navigationTimeoutMs);
    }

    const readStateLenient = async () => {
      try {
        return await evaluatePage(page, readPageState);
      } catch {
        return null;
      }
    };
    const throwIfPageClosed = () => {
      if (typeof page.isClosed === "function" && page.isClosed()) {
        throw new SessionError("session_closed", "Tab YouTube hoặc kết nối CDP đã đóng.");
      }
    };
    const throwIfPageBlocked = (state) => {
      if (state?.pageBlockKind) {
        throw new SessionError(
          "page_blocked",
          `YouTube đang chặn phiên đo (${state.pageBlockKind}).`,
          { blockKind: state.pageBlockKind },
        );
      }
    };
    const waitForAuthState = async () => {
      const deadline = Date.now() + timeouts.authStateTimeoutMs;
      while (Date.now() <= deadline) {
        throwIfPageClosed();
        const state = await readStateLenient();
        throwIfPageBlocked(state);
        if (state && typeof state.loggedIn === "boolean") {
          return state.loggedIn;
        }
        await sleep(timeouts.pollMs);
      }
      throw new SessionError("auth_state_unavailable", "Không đọc được trạng thái đăng nhập YouTube.");
    };
    const ensureAuth = async () => {
      const loggedIn = await waitForAuthState();
      const wanted = expectedAuth === "signed_in";
      if (loggedIn === wanted) {
        return;
      }
      if (!wanted) {
        throw new SessionError("auth_mismatch", "Trình duyệt đang đăng nhập YouTube nhưng phiên đo yêu cầu signed_out.");
      }
      log("Chưa thấy đăng nhập YouTube trong trình duyệt đo. Hãy đăng nhập trong cửa sổ đó; phiên đo sẽ tự tiếp tục.");
      const deadline = Date.now() + timeouts.authWaitTimeoutMs;
      while (Date.now() <= deadline) {
        throwIfPageClosed();
        const state = await readStateLenient();
        throwIfPageBlocked(state);
        if (state?.loggedIn === true) {
          return;
        }
        await sleep(timeouts.pollMs);
      }
      throw new SessionError("auth_timeout", "Hết thời gian chờ người dùng đăng nhập YouTube.");
    };
    const waitForCorrectPlayer = async (videoId, requireSameDocument) => {
      const deadline = Date.now() + timeouts.playerTimeoutMs;
      let sawCorrectVideo = false;
      while (Date.now() <= deadline) {
        throwIfPageClosed();
        const state = await readStateLenient();
        if (state) {
          throwIfPageBlocked(state);
          if (requireSameDocument && !state.marker) {
            throw new SessionError("spa_document_replaced", "Điều hướng SPA làm thay document, nên không dùng cho phép đo SPA.");
          }
          if (state.playerVideoId === videoId) {
            sawCorrectVideo = true;
            if (state.playabilityStatus && state.playabilityStatus !== "OK") {
              throw new SessionError(
                "video_blocked",
                `YouTube chặn hoặc không cho phát video này (playabilityStatus=${state.playabilityStatus}).`,
                { playabilityStatus: state.playabilityStatus },
              );
            }
            if (state.playabilityStatus === "OK" && state.hasPlayerApi && state.hasVideoElement) {
              return state;
            }
          } else if (!state.playerVideoId && state.playabilityStatus && state.playabilityStatus !== "OK") {
            throw new SessionError(
              "video_blocked",
              `YouTube chặn hoặc không cho phát video này (playabilityStatus=${state.playabilityStatus}).`,
              { playabilityStatus: state.playabilityStatus },
            );
          }
        }
        await sleep(timeouts.pollMs);
      }
      if (sawCorrectVideo) {
        throw new SessionError("player_timeout", "Player đúng video nhưng không sẵn sàng để đo trước thời hạn.");
      }
      throw new SessionError("wrong_video", "Player không nạp đúng video được yêu cầu.");
    };
    const waitForNoAds = async () => {
      const deadline = Date.now() + timeouts.adTimeoutMs;
      let announced = false;
      while (Date.now() <= deadline) {
        throwIfPageClosed();
        const state = await readStateLenient();
        if (state && !state.adShowing) {
          return;
        }
        if (!announced) {
          log("Phát hiện quảng cáo, đang chờ hoặc bỏ qua trước khi đo.");
          announced = true;
        }
        if (state?.skipAdAvailable) {
          try {
            await page.click(AD_SKIP_SELECTOR, { timeout: timeouts.adPollMs });
          } catch {
            try {
              await evaluatePage(page, clickSkipAdButton);
            } catch {
            }
          }
        }
        await sleep(timeouts.adPollMs);
      }
      throw new SessionError("ad_timeout", "Quảng cáo không kết thúc trước thời hạn nên không đo video này.");
    };
    const navigateSpa = async (videoId) => {
      const initial = await evaluatePage(page, readPageState);
      const youtubeHost = initial.host === "youtube.com" || initial.host.endsWith(".youtube.com");
      if (!youtubeHost) {
        throw new SessionError("spa_source_not_youtube", "Tab hiện tại không phải YouTube nên không thể điều hướng SPA.");
      }
      await evaluatePage(page, installSpaObserver);
      const before = await evaluatePage(page, readPageState);
      if (before.playerVideoId === videoId && before.locationVideoId === videoId) {
        return;
      }
      const path = `/watch?v=${videoId}`;
      await evaluatePage(page, pushSpaState, path);
      await sleep(timeouts.spaSettleMs);
      const afterPush = await readStateLenient();
      if (!afterPush || !afterPush.marker) {
        throw new SessionError("spa_document_replaced", "Điều hướng SPA làm thay document, nên không dùng cho phép đo SPA.");
      }
      const navigationStarted = afterPush.navigateStartCount > before.navigateStartCount ||
        afterPush.playerVideoId === videoId;
      if (!navigationStarted) {
        await evaluatePage(page, installSpaLink, path);
        try {
          await page.click(SPA_LINK_SELECTOR, { timeout: timeouts.spaClickTimeoutMs });
        } catch {
        } finally {
          try {
            await evaluatePage(page, removeSpaLink);
          } catch {
          }
        }
        await sleep(timeouts.spaSettleMs);
        const afterClick = await readStateLenient();
        if (!afterClick || !afterClick.marker) {
          throw new SessionError("spa_document_replaced", "Điều hướng SPA làm thay document, nên không dùng cho phép đo SPA.");
        }
      }
    };

    await ensureAuth();

    const visit = async (videoId, spa) => {
      if (closed) {
        throw new SessionError("session_closed", "Phiên CDP đã đóng.");
      }
      const targetVideoId = requireVideoId(videoId);
      if (typeof spa !== "boolean") {
        throw new SessionError("invalid_spa", "spa phải là boolean.");
      }
      await ensureAuth();
      if (spa) {
        await navigateSpa(targetVideoId);
      } else {
        await gotoPage(page, `${YOUTUBE_WATCH}${targetVideoId}`, timeouts.navigationTimeoutMs);
      }
      await waitForCorrectPlayer(targetVideoId, spa);
      await waitForNoAds();
      await ensureAuth();
      await waitForNoAds();
      await waitForCorrectPlayer(targetVideoId, spa);
    };

    return { page, version, visit, close };
  } catch (error) {
    const finalError = sessionError(error, "session_open_failed", "Không mở được phiên đo YouTube.");
    await close();
    throw finalError;
  }
}
