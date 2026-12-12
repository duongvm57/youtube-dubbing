import { fetchServerHealth } from "./health.ts";
import { DEFAULT_SERVER_ENDPOINT } from "../shared/server-endpoint.ts";

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "get-server-health") {
    return false;
  }
  fetchServerHealth(DEFAULT_SERVER_ENDPOINT).then(
    (health) => sendResponse({ ok: true, health }),
    (error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }),
  );
  return true;
});
