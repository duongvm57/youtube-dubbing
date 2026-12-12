import { mountPlayerButton, type PlayerButtonMount } from "./player-button.ts";

let activeMount: PlayerButtonMount | null = null;

export function startContentScript(doc: Document = document): PlayerButtonMount {
  activeMount?.disconnect();
  activeMount = mountPlayerButton(doc);
  return activeMount;
}

if (typeof document !== "undefined") {
  startContentScript(document);
}
