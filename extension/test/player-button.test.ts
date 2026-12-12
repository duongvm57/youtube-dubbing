import assert from "node:assert/strict";
import test from "node:test";
import {
  ensurePlayerButton,
  mountPlayerButton,
  PLAYER_BUTTON_ATTRIBUTE,
  PLAYER_BUTTON_SELECTOR,
  PLAYER_STYLES_ATTRIBUTE,
} from "../src/content/player-button.ts";

interface FakeMutationRecord {
  target: FakeElement;
  addedNodes: FakeElement[];
  removedNodes: FakeElement[];
}

class FakeElement {
  readonly nodeType = 1;
  readonly tagName: string;
  readonly namespaceURI: string | null;
  id = "";
  className = "";
  type = "";
  textContent = "";
  parentElement: FakeElement | null = null;
  readonly children: FakeElement[] = [];
  readonly attributes = new Map<string, string>();
  private readonly onMutate: (record: FakeMutationRecord) => void;

  constructor(
    tagName: string,
    onMutate: (record: FakeMutationRecord) => void,
    namespaceURI: string | null = null,
  ) {
    this.tagName = tagName.toUpperCase();
    this.namespaceURI = namespaceURI;
    this.onMutate = onMutate;
  }

  get firstChild(): FakeElement | null {
    return this.children[0] ?? null;
  }

  get firstElementChild(): FakeElement | null {
    return this.children[0] ?? null;
  }

  get nextElementSibling(): FakeElement | null {
    const siblings = this.parentElement?.children;
    if (!siblings) {
      return null;
    }
    const index = siblings.indexOf(this);
    return index === -1 ? null : (siblings[index + 1] ?? null);
  }

  contains(other: FakeElement | null): boolean {
    for (let cursor = other; cursor; cursor = cursor.parentElement) {
      if (cursor === this) {
        return true;
      }
    }
    return false;
  }

  closest(selector: string): FakeElement | null {
    return this.matchesSingle(selector) ? this : (this.parentElement?.closest(selector) ?? null);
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
    this.onMutate({ target: this, addedNodes: [child], removedNodes: [] });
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
    this.onMutate({ target: this, addedNodes: [child], removedNodes: [] });
    return child;
  }

  remove(): void {
    const parent = this.parentElement;
    if (!parent) {
      return;
    }
    const siblings = parent.children;
    const index = siblings.indexOf(this);
    if (index !== -1) {
      siblings.splice(index, 1);
    }
    this.parentElement = null;
    this.onMutate({ target: parent, addedNodes: [], removedNodes: [this] });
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
  private readonly callback: (records: FakeMutationRecord[]) => void;
  private doc: FakeDocument | null = null;
  private pending: FakeMutationRecord[] = [];

  constructor(callback: (records: FakeMutationRecord[]) => void) {
    this.callback = callback;
  }

  observe(target: FakeElement | FakeDocument): void {
    this.doc = target instanceof FakeDocument ? target : FakeDocument.ownerOf(target);
    this.doc?.observers.add(this);
  }

  disconnect(): void {
    this.pending = [];
    this.doc?.observers.delete(this);
  }

  enqueue(record: FakeMutationRecord): void {
    this.pending.push(record);
  }

  hasPending(): boolean {
    return this.pending.length > 0;
  }

  takeRecords(): FakeMutationRecord[] {
    const records = this.pending;
    this.pending = [];
    return records;
  }

  deliver(): void {
    const records = this.takeRecords();
    if (records.length > 0) {
      this.callback(records);
    }
  }
}

class FakeDocument {
  private static readonly owners = new WeakMap<FakeElement, FakeDocument>();
  readonly observers = new Set<FakeMutationObserver>();
  readonly documentElement: FakeElement;
  readonly head: FakeElement;
  readonly body: FakeElement;
  querySelectorCalls = 0;
  querySelectorAllCalls = 0;
  mutationCount = 0;
  private flushing = false;

  constructor() {
    this.documentElement = this.track(new FakeElement("html", (record) => this.notify(record)));
    this.head = this.track(new FakeElement("head", (record) => this.notify(record)));
    this.body = this.track(new FakeElement("body", (record) => this.notify(record)));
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

  private notify(record: FakeMutationRecord): void {
    this.mutationCount += 1;
    if (this.observers.size === 0) {
      return;
    }
    for (const observer of this.observers) {
      observer.enqueue(record);
    }
    if (this.flushing) {
      return;
    }
    this.flushing = true;
    try {
      let passes = 0;
      while ([...this.observers].some((observer) => observer.hasPending())) {
        if (++passes > 20) {
          throw new Error("MutationObserver loop exceeded max passes");
        }
        for (const observer of [...this.observers]) {
          observer.deliver();
        }
      }
    } finally {
      this.flushing = false;
    }
  }

  createElement(tag: string): FakeElement {
    return this.track(new FakeElement(tag, (record) => this.notify(record)));
  }

  createElementNS(ns: string, tag: string): FakeElement {
    return this.track(new FakeElement(tag, (record) => this.notify(record), ns));
  }

  getElementById(id: string): FakeElement | null {
    return this.documentElement.querySelector(`#${id}`);
  }

  querySelector(selector: string): FakeElement | null {
    this.querySelectorCalls += 1;
    return this.documentElement.querySelector(selector);
  }

  querySelectorAll(selector: string): FakeElement[] {
    this.querySelectorAllCalls += 1;
    return this.documentElement.querySelectorAll(selector);
  }

  resetCounters(): void {
    this.querySelectorCalls = 0;
    this.querySelectorAllCalls = 0;
    this.mutationCount = 0;
  }
}

function el(
  doc: FakeDocument,
  tag: string,
  attrs: Record<string, string> = {},
  children: FakeElement[] = [],
): FakeElement {
  const node = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, v);
  }
  for (const child of children) {
    node.appendChild(child);
  }
  return node;
}

function mountWithFakeObserver(doc: FakeDocument) {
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
  return { mount, listeners };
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
  const { mount, listeners } = mountWithFakeObserver(doc);

  assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 0);
  assert.equal(doc.querySelectorAll(`style[${PLAYER_STYLES_ATTRIBUTE}]`).length, 1);

  const { player, controls } = buildPlayerTree(doc, false);
  assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);
  assert.equal(controls.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);

  const stray = doc.createElement("button");
  stray.setAttribute(PLAYER_BUTTON_ATTRIBUTE, "");
  doc.body.appendChild(stray);
  const dup = doc.createElement("button");
  dup.setAttribute(PLAYER_BUTTON_ATTRIBUTE, "");
  controls.appendChild(dup);

  assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);
  assert.equal(controls.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);

  controls.remove();
  const replacedControls = doc.createElement("div");
  replacedControls.setAttribute("class", "ytp-right-controls");
  player.appendChild(replacedControls);

  assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);
  assert.equal(replacedControls.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);

  player.remove();
  const rebuilt = buildPlayerTree(doc, true);
  assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);
  assert.equal(rebuilt.controls.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);
  assert.equal(doc.querySelectorAll(`style[${PLAYER_STYLES_ATTRIBUTE}]`).length, 1);

  mount.disconnect();
  assert.equal(doc.observers.size, 0);
  assert.equal(listeners.get("yt-navigate-finish")?.size ?? 0, 0);
});

test("ensurePlayerButton_places_single_button_before_autoplay_across_dom_shapes", () => {
  const cases: Array<{
    name: string;
    setup: (
      doc: FakeDocument,
      controls: FakeElement,
    ) => { expectedParent: FakeElement; expectedAutoplay: FakeElement; existing?: FakeElement };
  }> = [
    {
      name: "nested ytp-right-controls-left group",
      setup(doc, controls) {
        const autoplay = el(doc, "button", { "data-tooltip-target-id": "ytp-autonav-toggle-button" });
        const leftGroup = el(doc, "div", { class: "ytp-right-controls-left" }, [
          autoplay,
          el(doc, "button", { class: "ytp-subtitles-button" }),
        ]);
        controls.appendChild(leftGroup);
        return { expectedParent: leftGroup, expectedAutoplay: autoplay };
      },
    },
    {
      name: "existing button outside nested group",
      setup(doc, controls) {
        const autoplay = el(doc, "button", { "data-tooltip-target-id": "ytp-autonav-toggle-button" });
        const leftGroup = el(doc, "div", { class: "ytp-right-controls-left" }, [autoplay]);
        const existing = el(doc, "button", { [PLAYER_BUTTON_ATTRIBUTE]: "" });
        controls.appendChild(leftGroup);
        controls.appendChild(existing);
        return { expectedParent: leftGroup, expectedAutoplay: autoplay, existing };
      },
    },
    {
      name: "existing button after autoplay",
      setup(doc, controls) {
        const autoplay = el(doc, "button", { "data-tooltip-target-id": "ytp-autonav-toggle-button" });
        const existing = el(doc, "button", { [PLAYER_BUTTON_ATTRIBUTE]: "" });
        const leftGroup = el(doc, "div", { class: "ytp-right-controls-left" }, [autoplay, existing]);
        controls.appendChild(leftGroup);
        return { expectedParent: leftGroup, expectedAutoplay: autoplay, existing };
      },
    },
    {
      name: "existing button separated from autoplay by sibling",
      setup(doc, controls) {
        const autoplay = el(doc, "button", { "data-tooltip-target-id": "ytp-autonav-toggle-button" });
        const existing = el(doc, "button", { [PLAYER_BUTTON_ATTRIBUTE]: "" });
        const leftGroup = el(doc, "div", { class: "ytp-right-controls-left" }, [
          existing,
          el(doc, "button", { class: "ytp-miniplayer-button" }),
          autoplay,
        ]);
        controls.appendChild(leftGroup);
        return { expectedParent: leftGroup, expectedAutoplay: autoplay, existing };
      },
    },
    {
      name: "autonav container nested inside button without tooltip id",
      setup(doc, controls) {
        const autoplay = el(doc, "button", { class: "ytp-button" }, [
          el(doc, "div", { class: "ytp-autonav-toggle-button-container" }),
        ]);
        const leftGroup = el(doc, "div", { class: "ytp-right-controls-left" }, [autoplay]);
        controls.appendChild(leftGroup);
        return { expectedParent: leftGroup, expectedAutoplay: autoplay };
      },
    },
    {
      name: "autonav container nested inside button with tooltip id",
      setup(doc, controls) {
        const autoplay = el(
          doc,
          "button",
          { class: "ytp-button", "data-tooltip-target-id": "ytp-autonav-toggle-button" },
          [el(doc, "div", { class: "ytp-autonav-toggle-button-container" })],
        );
        const leftGroup = el(doc, "div", { class: "ytp-right-controls-left" }, [autoplay]);
        controls.appendChild(leftGroup);
        return { expectedParent: leftGroup, expectedAutoplay: autoplay };
      },
    },
  ];

  for (const { name, setup } of cases) {
    const doc = new FakeDocument();
    const controls = el(doc, "div", { class: "ytp-right-controls" });
    doc.body.appendChild(el(doc, "div", { id: "movie_player" }, [controls]));
    const { expectedParent, expectedAutoplay, existing } = setup(doc, controls);

    const button = ensurePlayerButton(doc as unknown as Document) as unknown as FakeElement;
    assert.ok(button, name);
    if (existing) {
      assert.equal(button, existing, name);
    }
    assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1, name);
    assert.equal(button.parentElement, expectedParent, name);
    assert.equal(button.nextElementSibling, expectedAutoplay, name);
    assert.equal(expectedAutoplay.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 0, name);

    doc.resetCounters();
    assert.equal(ensurePlayerButton(doc as unknown as Document) as unknown as FakeElement, button, name);
    assert.equal(doc.mutationCount, 0, `${name}: idempotent re-run must not mutate DOM`);
  }
});

test("mountPlayerButton_tracks_late_anchor_and_group_moves_without_observer_loop", () => {
  const doc = new FakeDocument();
  const { mount } = mountWithFakeObserver(doc);

  const { controls } = buildPlayerTree(doc, false);
  const initialButton = doc.querySelector(PLAYER_BUTTON_SELECTOR);
  assert.ok(initialButton);

  const prevBtn = el(doc, "button", { class: "ytp-chapter-button" });
  const autoplay = el(doc, "button", {
    class: "ytp-button",
    "data-tooltip-target-id": "ytp-autonav-toggle-button",
  });
  const leftGroup = el(doc, "div", { class: "ytp-right-controls-left" }, [prevBtn, autoplay]);
  controls.appendChild(leftGroup);

  assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);
  assert.equal(initialButton.parentElement, leftGroup);
  assert.deepEqual(leftGroup.children, [prevBtn, initialButton, autoplay]);

  const movedGroup = el(doc, "div", { class: "ytp-right-controls-next" });
  controls.appendChild(movedGroup);
  movedGroup.appendChild(autoplay);

  assert.equal(doc.querySelectorAll(PLAYER_BUTTON_SELECTOR).length, 1);
  assert.equal(initialButton.parentElement, movedGroup);
  assert.deepEqual(movedGroup.children, [initialButton, autoplay]);

  mount.disconnect();
});

test("mountPlayerButton_skips_full_document_scans_on_feed_and_outside_player_mutations", () => {
  const doc = new FakeDocument();
  const { mount } = mountWithFakeObserver(doc);

  const feed = el(doc, "div", { id: "feed" });
  doc.body.appendChild(feed);

  doc.resetCounters();
  for (let i = 0; i < 40; i += 1) {
    feed.appendChild(el(doc, "div", { class: "ytd-rich-item-renderer" }, [el(doc, "span")]));
  }
  assert.equal(doc.querySelectorCalls, 0);
  assert.equal(doc.querySelectorAllCalls, 0);

  const autoplay = el(doc, "button", { "data-tooltip-target-id": "ytp-autonav-toggle-button" });
  const leftGroup = el(doc, "div", { class: "ytp-right-controls-left" }, [autoplay]);
  const captions = el(doc, "div", { class: "ytp-caption-window-container" });
  const player = el(doc, "div", { id: "movie_player" }, [
    captions,
    el(doc, "div", { class: "ytp-right-controls" }, [leftGroup]),
  ]);
  doc.body.appendChild(player);

  const button = leftGroup.querySelector(PLAYER_BUTTON_SELECTOR);
  assert.ok(button);
  assert.equal(button.nextElementSibling, autoplay);

  const comments = el(doc, "div", { id: "comments" });
  doc.body.appendChild(comments);

  doc.resetCounters();
  for (let i = 0; i < 40; i += 1) {
    comments.appendChild(el(doc, "div"));
    captions.appendChild(el(doc, "span"));
  }
  assert.equal(doc.querySelectorCalls, 0);
  assert.equal(doc.querySelectorAllCalls, 0);

  mount.disconnect();
});
