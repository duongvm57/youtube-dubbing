import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { fetchServerHealth, type ServerHealth } from "../src/background/health.ts";
import { DEFAULT_SERVER_ENDPOINT, type ServerEndpoint } from "../src/shared/server-endpoint.ts";
import {
  checkPopupServerHealth,
  createPopupHealthController,
  extractPopupDraft,
  fetchVoicesFromServer,
  isPopupDraftDirty,
  mergePopupDraftIntoSettings,
  parseVoicesPayload,
  type PopupHealthView,
} from "../src/ui/popup-state.ts";
import { createDefaultSettings, SAMPLE_VOICES } from "../src/ui/settings-store.ts";

async function withMockHealthServer(
  handler: (reqUrl: string, authHeader: string | undefined) => { status: number; body: unknown },
  run: (endpoint: ServerEndpoint) => Promise<void>,
): Promise<void> {
  const server = createServer((req, res) => {
    const result = handler(req.url ?? "/", req.headers.authorization);
    res.writeHead(result.status, { "content-type": "application/json" });
    res.end(JSON.stringify(result.body));
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });

  try {
    const address = server.address() as AddressInfo;
    await run({
      url: `http://127.0.0.1:${address.port}`,
      kind: "local",
    });
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

test("default_server_endpoint_stays_local_without_build_override", () => {
  assert.deepEqual(DEFAULT_SERVER_ENDPOINT, {
    url: "http://127.0.0.1:8765",
    kind: "local",
  });
});

test("popup_reports_server_ok_when_real_health_endpoint_is_ready", async () => {
  const payload: ServerHealth = {
    version: "0.1.0",
    state: "ready",
    ttsModel: "stub",
    sepModel: null,
    ytdlpVersion: "stub",
    authModes: ["token"],
  };

  await withMockHealthServer(
    (url) => {
      assert.equal(url, "/v1/health");
      return { status: 200, body: payload };
    },
    async (endpoint) => {
      const view = await checkPopupServerHealth(endpoint, fetchServerHealth);
      assert.equal(view.status, "ready");
      assert.equal(view.statusText, "Server: OK");
      assert.equal(view.voiceStage, "running");
      assert.equal(view.endpointUrl, endpoint.url);
      assert.equal(view.ttsModel, "stub");
      assert.deepEqual(view.authModes, ["token"]);
      assert.equal(view.retryDisabled, false);
    },
  );
});

test("popup_reports_loading_honestly_without_claiming_server_ok", async () => {
  await withMockHealthServer(
    () => ({
      status: 200,
      body: {
        version: "0.1.0",
        state: "loading",
        ttsModel: "vieneu-turbo",
        sepModel: null,
        ytdlpVersion: "2026.01.01",
        authModes: ["token"],
      },
    }),
    async (endpoint) => {
      const view = await checkPopupServerHealth(endpoint, fetchServerHealth);
      assert.equal(view.status, "loading");
      assert.notEqual(view.statusText, "Server: OK");
      assert.equal(view.voiceStage, "wait");
      assert.equal(view.ttsModel, "vieneu-turbo");
    },
  );
});

test("popup_reports_server_error_http_failure_and_malformed_payload_honestly", async () => {
  await withMockHealthServer(
    () => ({
      status: 200,
      body: {
        version: "0.1.0",
        state: "error",
        ttsModel: "stub",
        sepModel: null,
        ytdlpVersion: "stub",
        authModes: ["token"],
      },
    }),
    async (endpoint) => {
      const view = await checkPopupServerHealth(endpoint, fetchServerHealth);
      assert.equal(view.status, "error");
      assert.equal(view.statusText, "Server báo lỗi");
      assert.equal(view.voiceStage, "error");
    },
  );

  await withMockHealthServer(
    () => ({ status: 503, body: { error: "unavailable" } }),
    async (endpoint) => {
      const view = await checkPopupServerHealth(endpoint, fetchServerHealth);
      assert.equal(view.status, "error");
      assert.equal(view.statusText, "Không nối được server");
      assert.match(view.detailText, /503/);
      assert.equal(view.voiceStage, "error");
    },
  );

  await withMockHealthServer(
    () => ({ status: 200, body: { ok: true } }),
    async (endpoint) => {
      const view = await checkPopupServerHealth(endpoint, fetchServerHealth);
      assert.equal(view.status, "error");
      assert.notEqual(view.statusText, "Server: OK");
      assert.equal(view.voiceStage, "error");
    },
  );
});

test("popup_controller_emits_checking_and_ignores_stale_responses", async () => {
  const endpoint: ServerEndpoint = { url: "http://127.0.0.1:8765", kind: "local" };
  const updates: PopupHealthView[] = [];
  const resolvers: Array<(health: ServerHealth) => void> = [];

  const controller = createPopupHealthController(
    endpoint,
    () =>
      new Promise<ServerHealth>((resolve) => {
        resolvers.push(resolve);
      }),
    (view) => {
      updates.push(view);
    },
  );

  const first = controller.refresh();
  const second = controller.refresh();

  assert.equal(updates.length, 2);
  assert.equal(updates[0]?.status, "checking");
  assert.equal(updates[0]?.retryDisabled, true);

  resolvers[1]?.({
    version: "0.1.0",
    state: "ready",
    ttsModel: "stub",
    sepModel: null,
    ytdlpVersion: "stub",
    authModes: ["token"],
  });
  await second;

  resolvers[0]?.({
    version: "0.1.0",
    state: "error",
    ttsModel: "stub",
    sepModel: null,
    ytdlpVersion: "stub",
    authModes: ["token"],
  });
  await first;

  const finalView = updates.at(-1);
  assert.equal(finalView?.status, "ready");
  assert.equal(finalView?.statusText, "Server: OK");
});

test("popup_fetches_voices_from_server_and_falls_back_to_samples", async () => {
  await withMockHealthServer(
    (url, auth) => {
      assert.equal(url, "/v1/voices");
      assert.equal(auth, "Bearer test-tok");
      return {
        status: 200,
        body: [
          { id: "v1", name: "Lan Anh", gender: "Nữ", region: "miền Bắc" },
          { id: "v2", name: "Hải Nam" },
        ],
      };
    },
    async (endpoint) => {
      const list = await fetchVoicesFromServer(endpoint, "test-tok");
      assert.deepEqual(list, [
        { id: "v1", label: "Lan Anh · Nữ · miền Bắc" },
        { id: "v2", label: "Hải Nam" },
      ]);
    },
  );

  await withMockHealthServer(
    () => ({ status: 404, body: { detail: "not found" } }),
    async (endpoint) => {
      const fallback = await fetchVoicesFromServer(endpoint, null);
      assert.deepEqual(fallback, [...SAMPLE_VOICES]);
    },
  );

  assert.deepEqual(parseVoicesPayload(null), []);
});

test("popup_draft_tracks_dirty_state_and_merges_cleanly", () => {
  const settings = createDefaultSettings();
  const saved = extractPopupDraft(settings);
  const edited = { ...saved, playbackMode: "sub" as const, originalVolume: 20, translationSource: "youtube-vi" as const };

  assert.equal(isPopupDraftDirty(saved, saved), false);
  assert.equal(isPopupDraftDirty(saved, edited), true);

  const merged = mergePopupDraftIntoSettings(settings, edited);
  assert.equal(merged.playbackMode, "sub");
  assert.equal(merged.originalVolume, 20);
  assert.equal(merged.translationSource, "youtube-vi");
  assert.equal(merged.cacheLimitGb, settings.cacheLimitGb);
});
