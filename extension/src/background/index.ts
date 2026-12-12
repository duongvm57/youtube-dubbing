import { fetchServerHealth } from "./health.ts";
import { DEFAULT_SERVER_ENDPOINT } from "../shared/server-endpoint.ts";

export function startServiceWorker(): void {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (typeof message === "object" && message !== null && message.type === "get-server-health") {
      fetchServerHealth(DEFAULT_SERVER_ENDPOINT).then(
        (health) => sendResponse({ ok: true, health }),
        (error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }),
      );
      return true;
    }
    return false;
  });
}

startServiceWorker();
