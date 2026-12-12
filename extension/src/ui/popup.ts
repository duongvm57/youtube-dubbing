import { fetchServerHealth } from "../background/health.ts";
import { DEFAULT_SERVER_ENDPOINT } from "../shared/server-endpoint.ts";
import {
  createPopupHealthController,
  type PopupHealthView,
  type SignalStageState,
} from "./popup-state.ts";

const VOICE_STAGE_CLASS: Record<SignalStageState, string> = {
  idle: "signal-node-idle",
  running: "signal-node-running",
  wait: "signal-node-wait",
  error: "signal-node-error",
};

const VOICE_STAGE_RADIUS: Record<SignalStageState, string> = {
  idle: "2.5",
  running: "4",
  wait: "4",
  error: "3.5",
};

function applyPopupView(doc: Document, view: PopupHealthView): void {
  const serverRow = doc.querySelector<HTMLElement>("[data-dubflow-server-row]");
  const statusEl = doc.querySelector<HTMLElement>("[data-dubflow-server-status]");
  const endpointEl = doc.querySelector<HTMLElement>("[data-dubflow-server-endpoint]");
  const detailEl = doc.querySelector<HTMLElement>("[data-dubflow-server-detail]");
  const metaEl = doc.querySelector<HTMLElement>("[data-dubflow-server-meta]");
  const modelEl = doc.querySelector<HTMLElement>("[data-dubflow-server-model]");
  const authEl = doc.querySelector<HTMLElement>("[data-dubflow-server-auth]");
  const retryBtn = doc.querySelector<HTMLButtonElement>("[data-dubflow-retry-button]");
  const voiceNode = doc.querySelector<Element>('[data-dubflow-signal-stage="voice"]');

  if (serverRow) {
    serverRow.dataset.status = view.status;
  }
  if (statusEl) {
    statusEl.textContent = view.statusText;
  }
  if (endpointEl) {
    endpointEl.textContent = view.endpointUrl;
  }
  if (detailEl) {
    detailEl.textContent = view.detailText;
    detailEl.dataset.error = view.status === "error" ? "true" : "false";
  }
  if (metaEl && modelEl && authEl) {
    if (view.ttsModel !== null && view.authModes !== null) {
      metaEl.toggleAttribute("hidden", false);
      modelEl.textContent = view.ttsModel;
      authEl.textContent = view.authModes.length > 0 ? view.authModes.join(", ") : "không";
    } else {
      metaEl.toggleAttribute("hidden", true);
    }
  }
  if (retryBtn) {
    retryBtn.disabled = view.retryDisabled;
  }
  if (voiceNode) {
    voiceNode.setAttribute("class", VOICE_STAGE_CLASS[view.voiceStage]);
    voiceNode.setAttribute("r", VOICE_STAGE_RADIUS[view.voiceStage]);
  }
}

export function startPopup(doc: Document = document): { refresh: () => Promise<PopupHealthView> } {
  const controller = createPopupHealthController(DEFAULT_SERVER_ENDPOINT, fetchServerHealth, (view) => {
    applyPopupView(doc, view);
  });

  const retryBtn = doc.querySelector<HTMLButtonElement>("[data-dubflow-retry-button]");
  retryBtn?.addEventListener("click", () => {
    void controller.refresh();
  });

  void controller.refresh();
  return controller;
}

if (typeof document !== "undefined") {
  startPopup(document);
}
