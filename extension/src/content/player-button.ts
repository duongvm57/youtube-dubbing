const SVG_NS = "http://www.w3.org/2000/svg";

export const PLAYER_ROOT_SELECTOR = "#movie_player";
export const PLAYER_RIGHT_CONTROLS_SELECTOR = "#movie_player .ytp-right-controls";
export const PLAYER_BUTTON_ATTRIBUTE = "data-dubflow-player-button";
export const PLAYER_BUTTON_SELECTOR = `[${PLAYER_BUTTON_ATTRIBUTE}]`;
export const PLAYER_STYLES_ATTRIBUTE = "data-dubflow-player-styles";

const PLAYER_ROOT_ID = "movie_player";
const PLAYER_CONTROLS_CLASS_SELECTOR = ".ytp-right-controls";
const PLAYER_LEFT_CONTROLS_SELECTOR = ".ytp-right-controls-left";
const AUTOPLAY_ANCHOR_SELECTOR =
  '.ytp-autonav-toggle-button-container, [data-tooltip-target-id="ytp-autonav-toggle-button"], .ytp-autonav-toggle-button';

const PLAYER_BUTTON_LABEL = "Bật lồng tiếng DubFlow";

const PLAYER_BUTTON_CSS = `
[${PLAYER_BUTTON_ATTRIBUTE}] {
  appearance: none;
  border: 0;
  background: transparent;
  color: #FFFFFF;
  width: 40px;
  height: 40px;
  padding: 0;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  position: relative;
  vertical-align: top;
  flex: none;
  transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
}
[${PLAYER_BUTTON_ATTRIBUTE}]:hover {
  background: rgba(255, 255, 255, 0.12);
}
[${PLAYER_BUTTON_ATTRIBUTE}]:focus-visible {
  outline: 2px solid #8DB2FF;
  outline-offset: 2px;
}
[${PLAYER_BUTTON_ATTRIBUTE}] .dubflow-logo-svg {
  display: block;
  width: 22px;
  height: 22px;
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  [${PLAYER_BUTTON_ATTRIBUTE}] {
    transition-duration: 0.01ms !important;
  }
}
`.trim();

function createSvgElement(doc: Document, tag: string, attributes: Record<string, string>): Element {
  const element = doc.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value);
  }
  return element;
}

export function createPlayerButtonIcon(doc: Document): Element {
  const svg = createSvgElement(doc, "svg", {
    class: "dubflow-logo-svg",
    viewBox: "0 0 32 32",
    fill: "none",
    "aria-hidden": "true",
  });

  svg.appendChild(
    createSvgElement(doc, "rect", {
      x: "2.5",
      y: "2.5",
      width: "27",
      height: "27",
      rx: "7.5",
      fill: "rgba(255,255,255,0.10)",
      stroke: "#FFFFFF",
      "stroke-width": "1.8",
    }),
  );
  svg.appendChild(
    createSvgElement(doc, "rect", {
      x: "12",
      y: "10.8",
      width: "12.5",
      height: "2.6",
      rx: "1.3",
      fill: "#FFFFFF",
      "fill-opacity": "0.45",
    }),
  );
  svg.appendChild(
    createSvgElement(doc, "circle", {
      cx: "8.6",
      cy: "19.3",
      r: "1.7",
      fill: "#FFFFFF",
    }),
  );
  svg.appendChild(
    createSvgElement(doc, "rect", {
      x: "12",
      y: "18",
      width: "13.5",
      height: "2.6",
      rx: "1.3",
      fill: "#FFFFFF",
    }),
  );

  return svg;
}

export function createPlayerButton(doc: Document): HTMLButtonElement {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "ytp-button dubflow-player-button";
  button.setAttribute(PLAYER_BUTTON_ATTRIBUTE, "");
  button.setAttribute("data-signal", "off");
  button.setAttribute("aria-label", PLAYER_BUTTON_LABEL);
  button.setAttribute("aria-pressed", "false");
  button.setAttribute("title", PLAYER_BUTTON_LABEL);
  button.appendChild(createPlayerButtonIcon(doc));
  return button;
}

interface MountTarget {
  parent: Element;
  anchor: Element | null;
}

function resolveMountTarget(controls: Element): MountTarget | null {
  const matched = controls.querySelector(AUTOPLAY_ANCHOR_SELECTOR);
  if (matched) {
    const buttonAncestor = matched.closest("button");
    const anchor = buttonAncestor && controls.contains(buttonAncestor) ? buttonAncestor : matched;
    const parent = anchor.parentElement;
    if (parent && !parent.closest("button")) {
      return { parent, anchor };
    }
  }

  const leftGroup = controls.querySelector(PLAYER_LEFT_CONTROLS_SELECTOR);
  const parent = leftGroup && !leftGroup.closest("button") ? leftGroup : controls;
  return parent.closest("button") ? null : { parent, anchor: null };
}

function isButtonInPlace(button: HTMLButtonElement, target: MountTarget): boolean {
  if (button.parentElement !== target.parent) {
    return false;
  }
  return target.anchor
    ? button.nextElementSibling === target.anchor
    : target.parent.firstElementChild === button;
}

function hasAddedPlayerButton(nodes: ArrayLike<Node>): boolean {
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (node && node.nodeType === 1 && (node as Element).hasAttribute(PLAYER_BUTTON_ATTRIBUTE)) {
      return true;
    }
  }
  return false;
}

export function ensurePlayerStyles(doc: Document): void {
  const host = doc.head ?? doc.documentElement;
  if (!host || host.querySelector(`style[${PLAYER_STYLES_ATTRIBUTE}]`)) {
    return;
  }
  const style = doc.createElement("style");
  style.setAttribute(PLAYER_STYLES_ATTRIBUTE, "");
  style.textContent = PLAYER_BUTTON_CSS;
  host.appendChild(style);
}

export function ensurePlayerButton(doc: Document): HTMLButtonElement | null {
  const controls =
    doc.getElementById(PLAYER_ROOT_ID)?.querySelector(PLAYER_CONTROLS_CLASS_SELECTOR) ?? null;
  const allButtons = Array.from(doc.querySelectorAll<HTMLButtonElement>(PLAYER_BUTTON_SELECTOR));
  const target = controls ? resolveMountTarget(controls) : null;

  if (!controls || !target) {
    for (const button of allButtons) {
      button.remove();
    }
    return null;
  }

  const kept =
    allButtons.find((button) => isButtonInPlace(button, target)) ??
    allButtons.find(
      (button) =>
        button !== target.anchor && !button.contains(target.parent) && controls.contains(button),
    ) ??
    createPlayerButton(doc);

  for (const button of allButtons) {
    if (button !== kept) {
      button.remove();
    }
  }

  if (!isButtonInPlace(kept, target)) {
    target.parent.insertBefore(kept, target.anchor ?? target.parent.firstElementChild);
  }

  return kept;
}

export interface PlayerButtonMount {
  disconnect: () => void;
}

export function mountPlayerButton(
  doc: Document = document,
  win: Pick<Window, "addEventListener" | "removeEventListener"> | null =
    typeof window !== "undefined" ? window : null,
  ObserverCtor: typeof MutationObserver | undefined =
    typeof MutationObserver !== "undefined" ? MutationObserver : undefined,
): PlayerButtonMount {
  let trackedControls: Element | null = null;
  let observer: MutationObserver | null = null;

  const reconcile = (): void => {
    ensurePlayerStyles(doc);
    ensurePlayerButton(doc);
    trackedControls =
      doc.getElementById(PLAYER_ROOT_ID)?.querySelector(PLAYER_CONTROLS_CLASS_SELECTOR) ?? null;
    observer?.takeRecords();
  };

  const shouldReconcile = (records: MutationRecord[]): boolean => {
    const player = doc.getElementById(PLAYER_ROOT_ID);
    if (!player) {
      return trackedControls !== null || records.some((r) => hasAddedPlayerButton(r.addedNodes));
    }
    const controls = trackedControls;
    if (!controls || !player.contains(controls)) {
      return true;
    }
    return records.some((r) => controls.contains(r.target) || hasAddedPlayerButton(r.addedNodes));
  };

  reconcile();

  const observeTarget = doc.documentElement ?? doc.body ?? doc;
  if (ObserverCtor && observeTarget) {
    observer = new ObserverCtor((records) => {
      if (shouldReconcile(records)) {
        reconcile();
      }
    });
    observer.observe(observeTarget, { childList: true, subtree: true });
  }

  win?.addEventListener("yt-navigate-finish", reconcile);

  return {
    disconnect(): void {
      observer?.disconnect();
      win?.removeEventListener("yt-navigate-finish", reconcile);
    },
  };
}
