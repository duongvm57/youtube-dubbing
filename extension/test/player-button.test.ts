import assert from "node:assert/strict";
import test from "node:test";
import {
  ensurePlayerButton,
  mountPlayerButton,
  PLAYER_BUTTON_ATTRIBUTE,
  PLAYER_BUTTON_SELECTOR,
  PLAYER_STYLES_ATTRIBUTE,
} from "../src/content/player-button.ts";

class FakeElement {
  readonly tagName: string;
  readonly namespaceURI: string | null;
  id = "";
  className = "";
  type = "";
  textContent = "";
  parentElement: FakeElement | null = null;
  readonly children: FakeElement[] = [];
  readonly attributes = new Map<string, string>();
  private readonly onMutate: () => void;

  constructor(tagName: string, onMutate: () => void, namespaceURI: string | null = null) {
    this.tagName = tagName.toUpperCase();
    this.namespaceURI = namespaceURI;
    this.onMutate = onMutate;
  }

  get firstChild(): FakeElement | null {
    return this.children[0] ?? null;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
    if (name === "id") {
      this.id = value;
    } else if (name === "class") {
      this.className = value;
    }
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  appendChild(child: FakeElement): FakeElement {
    if (child.parentElement) {
      child.remove();
    }
    child.parentElement = this;
    this.children.push(child);
    this.onMutate();
    return child;
  }

  insertBefore(child: FakeElement, reference: FakeElement | null): FakeElement {
    if (child.parentElement) {
      child.remove();
    }
    child.parentElement = this;
    if (reference === null) {
      this.children.push(child);
    } else {
      const index = this.children.indexOf(reference);
      if (index === -1) {
        this.children.push(child);
      } else {
        this.children.splice(index, 0, child);
      }
    }
    this.onMutate();
    return child;
  }

  remove(): void {
    if (!this.parentElement) {
      return;
    }
    const siblings = this.parentElement.children;
    const index = siblings.indexOf(this);
    if (index !== -1) {
      siblings.splice(index, 1);
    }
    this.parentElement = null;
    this.onMutate();
  }

  matchesSingle(selector: string): boolean {
    const trimmed = selector.trim();
    if (trimmed.includes(",")) {
      return trimmed.split(",").some((part) => this.matchesSingle(part));
    }
    if (trimmed.startsWith("#")) {
      return this.id === trimmed.slice(1);
    }
    if (trimmed.startsWith(".")) {
      return this.className.split(/\s+/).includes(trimmed.slice(1));
    }
    const tagAttrMatch = /^([a-zA-Z]+)\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(trimmed);
    if (tagAttrMatch) {
      const [, tag, attr, expected] = tagAttrMatch;
      if (this.tagName !== tag!.toUpperCase()) {
        return false;
      }
      if (expected !== undefined) {
        return this.getAttribute(attr!) === expected;
      }
      return this.hasAttribute(attr!);
    }
    const attrMatch = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(trimmed);
    if (attrMatch) {
      const [, attr, expected] = attrMatch;
      if (expected !== undefined) {
        return this.getAttribute(attr!) === expected;
      }
      return this.hasAttribute(attr!);
    }
    return this.tagName === trimmed.toUpperCase();
  }

  querySelectorAll(selector: string): FakeElement[] {
    const parts = selector.trim().split(/\s+/);
    if (parts.length === 2) {
      const [ancestorSelector, descendantSelector] = parts;
      const results: FakeElement[] = [];
      for (const ancestor of this.querySelectorAll(ancestorSelector!)) {
        results.push(...ancestor.querySelectorAll(descendantSelector!));
      }
      return results;
    }

    const matches: FakeElement[] = [];
    const visit = (node: FakeElement): void => {
      for (const child of node.children) {
        if (child.matchesSingle(selector)) {
          matches.push(child);
        }
        visit(child);
      }
    };
    visit(this);
    return matches;
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

class FakeMutationObserver {
  private readonly callback: () => void;
  private doc: FakeDocument | null = null;

  constructor(callback: () => void) {
    this.callback = callback;
  }

  observe(target: FakeElement | FakeDocument): void {
    this.doc = target instanceof FakeDocument ? target : FakeDocument.ownerOf(target);
    this.doc?.observers.add(this.callback);
  }

  disconnect(): void {
    this.doc?.observers.delete(this.callback);
  }
}

class FakeDocument {
  private static readonly owners = new WeakMap<FakeElement, FakeDocument>();
  readonly observers = new Set<() => void>();
  readonly documentElement: FakeElement;
  readonly head: FakeElement;
  readonly body: FakeElement;
  private notifying = false;

  constructor() {
    this.documentElement = this.track(new FakeElement("html", () => this.notify()));
    this.head = this.track(new FakeElement("head", () => this.notify()));
    this.body = this.track(new FakeElement("body", () => this.notify()));
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
  }

  static ownerOf(el: FakeElement): FakeDocument | null {
    return FakeDocument.owners.get(el) ?? null;
  }

  private track(el: FakeElement): FakeElement {
    FakeDocument.owners.set(el, this);
    return el;
  }

  private notify(): void {
    if (this.notifying) {
      return;
    }
    this.notifying = true;
    try {
      for (const callback of [...this.observers]) {
        callback();
      }
    } finally {
      this.notifying = false;
    }
  }

  createElement(tag: string): FakeElement {
    return this.track(new FakeElement(tag, () => this.notify()));
  }

  createElementNS(ns: string, tag: string): FakeElement {
    return this.track(new FakeElement(tag, () => this.notify(), ns));
  }

  querySelector(selector: string): FakeElement | null {
    return this.documentElement.querySelector(selector);
  }

  querySelectorAll(selector: string): FakeElement[] {
    return this.documentElement.querySelectorAll(selector);
  }
}

function buildPlayerTree(doc: FakeDocument, includeAutoplay = true): {
  player: FakeElement;
  controls: FakeElement;
  autoplay: FakeElement | null;
} {
  const player = doc.createElement("div");
  player.setAttribute("id", "movie_player");

  const controls = doc.createElement("div");
  controls.setAttribute("class", "ytp-right-controls");

  let autoplay: FakeElement | null = null;
  if (includeAutoplay) {
    autoplay = doc.createElement("div");
    autoplay.setAttribute("class", "ytp-autonav-toggle-button-container");
    controls.appendChild(autoplay);
  }

  const cc = doc.createElement("button");
  cc.setAttribute("class", "ytp-subtitles-button");
  controls.appendChild(cc);

  player.appendChild(controls);
  doc.body.appendChild(player);
  return { player, controls, autoplay };
}

test("ensurePlayerButton_does_not_mount_without_movie_player_controls", () => {
  const doc = new FakeDocument();
  const result = ensurePlayerButton(doc as unknown as Document);
  assert.equal(result, null);
  assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 0);
});

test("ensurePlayerButton_mounts_single_accessible_button_with_design_icon_before_autoplay", () => {
  const doc = new FakeDocument();
  const { controls, autoplay } = buildPlayerTree(doc, true);

  const first = ensurePlayerButton(doc as unknown as Document) as unknown as FakeElement;
  const second = ensurePlayerButton(doc as unknown as Document) as unknown as FakeElement;

  assert.equal(first, second);
  assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);
  assert.equal(controls.children[0], first);
  assert.equal(controls.children[1], autoplay);

  assert.equal(first.tagName, "BUTTON");
  assert.equal(first.type, "button");
  assert.equal(first.hasAttribute(PLAYER_BUTTON_ATTRIBUTE), true);
  assert.equal(first.getAttribute("data-signal"), "off");
  assert.equal(first.getAttribute("aria-pressed"), "false");
  assert.ok((first.getAttribute("aria-label") ?? "").includes("DubFlow"));

  const svg = first.children[0];
  assert.ok(svg);
  assert.equal(svg.tagName, "SVG");
  assert.equal(svg.namespaceURI, "http://www.w3.org/2000/svg");
  assert.equal(svg.getAttribute("viewBox"), "0 0 32 32");
  assert.equal(svg.getAttribute("aria-hidden"), "true");
  assert.deepEqual(
    svg.children.map((node) => node.tagName),
    ["RECT", "RECT", "CIRCLE", "RECT"],
  );
});

test("mountPlayerButton_restores_single_button_across_dom_replacements_and_cleans_duplicates", () => {
  const doc = new FakeDocument();
  const listeners = new Map<string, Set<() => void>>();
  const fakeWindow = {
    addEventListener(type: string, listener: () => void) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type: string, listener: () => void) {
      listeners.get(type)?.delete(listener);
    },
  };

  const mount = mountPlayerButton(
    doc as unknown as Document,
    fakeWindow as unknown as Window,
    FakeMutationObserver as unknown as typeof MutationObserver,
  );

  // Initially no player -> 0 buttons, 1 style tag
  assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 0);
  assert.equal(doc.querySelectorAll(`style[${PLAYER_STYLES_ATTRIBUTE}]`).length, 1);

  // Player appears dynamically -> strictly 1 button
  const { player, controls } = buildPlayerTree(doc, false);
  assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);
  assert.equal(controls.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);

  // Inject stray duplicate outside controls + duplicate inside controls -> reconciled back to 1
  const stray = doc.createElement("button");
  stray.setAttribute(PLAYER_BUTTON_ATTRIBUTE, "");
  doc.body.appendChild(stray);
  const dup = doc.createElement("button");
  dup.setAttribute(PLAYER_BUTTON_ATTRIBUTE, "");
  controls.appendChild(dup);

  assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);
  assert.equal(controls.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);

  // Replace .ytp-right-controls inside #movie_player -> restored automatically
  controls.remove();
  const replacedControls = doc.createElement("div");
  replacedControls.setAttribute("class", "ytp-right-controls");
  player.appendChild(replacedControls);

  assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);
  assert.equal(replacedControls.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);

  // Replace entire #movie_player -> restored automatically
  player.remove();
  const rebuilt = buildPlayerTree(doc, true);
  assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);
  assert.equal(rebuilt.controls.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);
  assert.equal(doc.querySelectorAll(`style[${PLAYER_STYLES_ATTRIBUTE}]`).length, 1);

  mount.disconnect();
  assert.equal(doc.observers.size, 0);
  assert.equal(listeners.get("yt-navigate-finish")?.size ?? 0, 0);
});
