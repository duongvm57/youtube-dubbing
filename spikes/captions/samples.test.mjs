import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { prepare } from './samples.mjs';

function testId(prefix, index) {
  return prefix + index.toString(36).padStart(10, '0');
}

function manualTracks(...languages) {
  return languages.map((languageCode) => ({
    languageCode,
    kind: '',
    isTranslatable: true,
    name: { simpleText: languageCode },
    baseUrl: `https://captures.invalid/api?v=fake&lang=${languageCode}&signature=fake`,
  }));
}

function asrTracks(...languages) {
  return manualTracks(...languages).map((track) => ({ ...track, kind: 'asr' }));
}

function playerResponse(videoId, scenario) {
  const tracks = scenario.tracks ?? asrTracks('en');
  return {
    videoDetails: {
      videoId,
      lengthSeconds: String(scenario.duration ?? 300),
      isLiveContent: Boolean(scenario.live),
    },
    playabilityStatus: {
      status: scenario.status ?? 'OK',
      reason: scenario.reason ?? '',
    },
    captions: tracks.length
      ? { playerCaptionsTracklistRenderer: { captionTracks: tracks } }
      : undefined,
  };
}

function videoIdFromUrl(text) {
  const url = new URL(text);
  const parts = url.pathname.split('/').filter(Boolean);
  if (url.pathname === '/watch') {
    return url.searchParams.get('v') || '';
  }
  if (parts[0] === 'shorts') {
    return parts[1] || '';
  }
  return '';
}

function restoreGlobal(name, value) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  return () => {
    if (previous) {
      Object.defineProperty(globalThis, name, previous);
    } else {
      delete globalThis[name];
    }
  };
}

function runInFakeBrowser(fn, { href, response, bodyText = '', anchors = [], player = null, errorText = '' }) {
  const fakeDocument = {
    body: { innerText: bodyText },
    querySelector(selector) {
      return selector === '.html5-video-player' ? player : null;
    },
    querySelectorAll(selector) {
      if (selector === 'a[href]') {
        return anchors;
      }
      if (selector.includes('player-error') && errorText) {
        return [{ innerText: errorText }];
      }
      return [];
    },
  };
  const restores = [
    restoreGlobal('window', { ytInitialPlayerResponse: response }),
    restoreGlobal('document', fakeDocument),
    restoreGlobal('location', new URL(href)),
  ];
  try {
    return fn();
  } finally {
    for (const restore of restores.reverse()) {
      restore();
    }
  }
}

function anchor(href) {
  return {
    getAttribute(name) {
      return name === 'href' ? href : null;
    },
  };
}

class FakePage {
  constructor({ scenarios = new Map(), links = new Map(), initialUrl = 'https://www.youtube.com/' } = {}) {
    this.scenarios = scenarios;
    this.links = links;
    this.currentUrl = initialUrl;
    this.navigations = [];
    this.waits = [];
    this.evaluationCount = 0;
  }

  url() {
    return this.currentUrl;
  }

  async goto(url, options) {
    this.navigations.push({ url, options });
    this.currentUrl = url;
  }

  async waitForTimeout(milliseconds) {
    this.waits.push(milliseconds);
  }

  async evaluate(fn) {
    this.evaluationCount += 1;
    if (fn.name === 'readPlayerSnapshot') {
      const videoId = videoIdFromUrl(this.currentUrl);
      const scenario = this.scenarios.get(videoId) || {};
      const response = scenario.playerFallback ? null : playerResponse(videoId, scenario);
      const player = scenario.playerFallback
        ? { getPlayerResponse: () => playerResponse(videoId, scenario) }
        : null;
      return runInFakeBrowser(fn, {
        href: this.currentUrl,
        response,
        player,
        bodyText: scenario.bodyText || '',
        errorText: scenario.errorText || '',
      });
    }
    if (fn.name === 'readVideoLinks') {
      return runInFakeBrowser(fn, {
        href: this.currentUrl,
        response: {},
        anchors: (this.links.get(this.currentUrl) || []).map(anchor),
      });
    }
    throw new Error(`evaluate không mong đợi: ${fn.name}`);
  }
}

async function makeDataset(t, initialText = null) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'caption-samples-'));
  t.after(async () => {
    await rm(directory, { recursive: true, force: true });
  });
  const template = initialText ?? await readFile(new URL('./videos.template.csv', import.meta.url), 'utf8');
  await writeFile(path.join(directory, 'videos.csv'), template, 'utf8');
  return { directory, template };
}

function yesSeed(index, hintTags, extra = {}) {
  return { id: testId('y', index), purpose: 'yes', hintTags, ...extra };
}

function standardSeeds() {
  const seeds = [
    yesSeed(1, ['manual', 'multi_language', 'has_vi']),
    yesSeed(2, ['asr']),
  ];
  for (let index = 3; index <= 14; index += 1) {
    if (index === 5) {
      seeds.push(yesSeed(index, ['asr', 'shorts'], { shorts: true }));
    } else {
      seeds.push(yesSeed(index, index % 2 ? ['manual'] : ['asr']));
    }
  }
  seeds.push({ id: testId('c', 1), purpose: 'control', hintTags: [] });
  return seeds;
}

function standardScenarios() {
  const scenarios = new Map();
  scenarios.set(testId('y', 1), { tracks: manualTracks('en', 'vi', 'fr'), duration: 620 });
  scenarios.set(testId('y', 2), { tracks: asrTracks('en'), duration: 420 });
  scenarios.set(testId('y', 5), { tracks: asrTracks('en'), duration: 75 });
  for (let index = 3; index <= 14; index += 1) {
    if (!scenarios.has(testId('y', index))) {
      scenarios.set(testId('y', index), {
        tracks: index % 2 ? manualTracks('en') : asrTracks('en'),
        duration: 300 + index,
      });
    }
  }
  scenarios.set(testId('c', 1), { tracks: [], duration: 180 });
  return scenarios;
}

function prepareOptions(seeds) {
  return {
    seeds,
    discoverySources: [],
    interCandidateDelayMs: 0,
    snapshotTimeoutMs: 10,
    snapshotPollMs: 1,
  };
}

function parseGeneratedCsv(text) {
  const lines = text.trimEnd().split('\n');
  const header = lines[0].split(',');
  return {
    header,
    rows: lines.slice(1).map((line) => {
      const values = line.split(',');
      return Object.fromEntries(header.map((field, index) => [field, values[index]]));
    }),
  };
}

test('prepare điền template bằng tag thật, đủ coverage và không đụng timedtext', async (t) => {
  const { directory } = await makeDataset(t);
  const seeds = standardSeeds();
  const page = new FakePage({ scenarios: standardScenarios() });

  const result = await prepare(page, directory, prepareOptions(seeds));

  assert.equal(result.changed, true);
  assert.equal(result.networkOperations, 15);
  assert.equal(result.discoveryPages, 0);
  assert.equal(result.selected.yes.length, 14);

  const output = await readFile(path.join(directory, 'videos.csv'), 'utf8');
  const { header, rows } = parseGeneratedCsv(output);
  assert.deepEqual(header, ['case_id', 'expected_track', 'tags', 'video_ref', 'notes']);
  assert.equal(rows.length, 15);
  assert.equal(rows.filter((row) => row.expected_track === 'yes').length, 14);
  assert.equal(rows.filter((row) => row.expected_track === 'no').length, 1);
  assert.equal(new Set(rows.map((row) => row.video_ref)).size, 15);

  const coverage = new Set(rows
    .filter((row) => row.expected_track === 'yes')
    .flatMap((row) => row.tags.split(';').filter(Boolean)));
  for (const tag of ['manual', 'asr', 'multi_language', 'has_vi', 'shorts']) {
    assert.ok(coverage.has(tag), `thiếu ${tag}`);
  }

  assert.equal(rows[0].tags, 'manual;multi_language;has_vi');
  assert.equal(rows[1].tags, 'asr');
  assert.notEqual(rows[1].tags, 'manual;has_vi');
  const control = rows.find((row) => row.expected_track === 'no');
  assert.equal(control.tags, 'no_captions');
  assert.ok(control.video_ref.includes(testId('c', 1)));

  const shortsRow = rows.find((row) => row.video_ref.includes(testId('y', 5)));
  assert.ok(shortsRow, 'thiếu case shorts');
  assert.equal(shortsRow.tags, 'asr;shorts');
  assert.match(shortsRow.notes, /shorts_duration_s=75/);
  assert.doesNotMatch(shortsRow.notes, /shorts_duration_below/);

  assert.doesNotMatch(output, /timedtext|baseUrl|signature/);
  assert.ok(page.navigations.every(({ url }) => !url.includes('timedtext')));
  assert.ok(page.navigations.every(({ url }) => url.startsWith('https://www.youtube.com/') || url.startsWith('https://youtu.be/')));

  const navigationCount = page.navigations.length;
  const secondRun = await prepare(page, directory, prepareOptions(seeds));
  assert.equal(secondRun.changed, false);
  assert.equal(secondRun.reason, 'existing_video_ref');
  assert.equal(secondRun.networkOperations, 0);
  assert.equal(page.navigations.length, navigationCount);
  assert.equal(await readFile(path.join(directory, 'videos.csv'), 'utf8'), output);
});

test('prepare không ghi đè videos.csv đã có video_ref và không gọi mạng', async (t) => {
  const template = await readFile(new URL('./videos.template.csv', import.meta.url), 'utf8');
  const filled = template.replace(
    'V01,yes,manual,,',
    'V01,yes,manual,https://www.youtube.com/watch?v=AAAAAAAAAAA,',
  );
  const { directory } = await makeDataset(t, filled);
  const page = new FakePage({ scenarios: standardScenarios() });

  const result = await prepare(page, directory, prepareOptions(standardSeeds()));

  assert.equal(result.changed, false);
  assert.equal(result.reason, 'existing_video_ref');
  assert.equal(result.networkOperations, 0);
  assert.equal(page.navigations.length, 0);
  assert.equal(page.evaluationCount, 0);
  assert.equal(await readFile(path.join(directory, 'videos.csv'), 'utf8'), filled);
});

test('prepare dừng ngay khi gặp bot-check và không ghi CSV', async (t) => {
  const { directory, template } = await makeDataset(t);
  const seeds = standardSeeds();
  const scenarios = standardScenarios();
  scenarios.set(testId('y', 1), {
    status: 'LOGIN_REQUIRED',
    reason: 'Sign in to confirm you\'re not a bot',
    bodyText: 'Sign in to confirm you\'re not a bot',
    tracks: [],
  });
  const page = new FakePage({ scenarios });

  await assert.rejects(
    prepare(page, directory, prepareOptions(seeds)),
    (error) => error.code === 'bot_check',
  );

  assert.equal(page.navigations.length, 1);
  assert.equal(await readFile(path.join(directory, 'videos.csv'), 'utf8'), template);
});

test('prepare ưu tiên Shorts đủ dài khi có lựa chọn', async (t) => {
  const { directory } = await makeDataset(t);
  const short40 = testId('y', 20);
  const short80 = testId('y', 21);
  const seeds = [
    yesSeed(1, ['manual', 'multi_language', 'has_vi']),
    { id: short40, purpose: 'yes', hintTags: ['asr', 'shorts'], shorts: true },
    { id: short80, purpose: 'yes', hintTags: ['asr', 'shorts'], shorts: true },
  ];
  for (let index = 3; index <= 14; index += 1) {
    seeds.push(yesSeed(index, index % 2 ? ['manual'] : ['asr']));
  }
  seeds.push({ id: testId('c', 1), purpose: 'control', hintTags: [] });

  const scenarios = standardScenarios();
  scenarios.set(short40, { tracks: asrTracks('en'), duration: 40 });
  scenarios.set(short80, { tracks: asrTracks('en'), duration: 80 });
  const page = new FakePage({ scenarios });

  const result = await prepare(page, directory, prepareOptions(seeds));
  const output = await readFile(path.join(directory, 'videos.csv'), 'utf8');

  assert.equal(result.changed, true);
  assert.ok(output.includes(short80));
  assert.ok(!output.includes(short40));
  const { rows } = parseGeneratedCsv(output);
  const shortsRow = rows.find((row) => row.video_ref.includes(short80));
  assert.match(shortsRow.notes, /shorts_duration_s=80/);
});

test('prepare tìm thêm qua trang search khi seed không đủ và vẫn offline trong test', async (t) => {
  const { directory } = await makeDataset(t);
  const query = 'samples fallback';
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  const discoveredIds = Array.from({ length: 15 }, (_, index) => testId('d', index + 1));
  const links = [
    `https://www.youtube.com/watch?v=${discoveredIds[0]}`,
    'https://www.youtube.com/watch?v=invalid',
    `https://www.youtube.com/watch?v=${discoveredIds[0]}`,
    ...discoveredIds.slice(1, 3).map((id) => `https://www.youtube.com/shorts/${id}`),
    ...discoveredIds.slice(3).map((id) => `https://www.youtube.com/watch?v=${id}`),
  ];
  const scenarios = new Map();
  scenarios.set(discoveredIds[0], { tracks: manualTracks('en', 'vi', 'fr'), duration: 620 });
  scenarios.set(discoveredIds[1], { tracks: asrTracks('en'), duration: 75 });
  scenarios.set(discoveredIds[2], { tracks: asrTracks('en'), duration: 90 });
  for (const id of discoveredIds.slice(3, 14)) {
    scenarios.set(id, { tracks: asrTracks('en'), duration: 300 });
  }
  scenarios.set(discoveredIds[14], { tracks: [], duration: 240 });
  const page = new FakePage({
    scenarios,
    links: new Map([[searchUrl, links]]),
  });

  const result = await prepare(page, directory, {
    seeds: [],
    discoverySources: [{
      name: 'fallback-search',
      type: 'search',
      query,
      purpose: 'yes',
      hintTags: ['manual', 'asr', 'multi_language', 'has_vi', 'shorts'],
    }],
    interCandidateDelayMs: 0,
    snapshotTimeoutMs: 10,
    snapshotPollMs: 1,
    discoveryLinksPerPage: 15,
  });

  assert.equal(result.changed, true);
  assert.equal(result.discoveryPages, 1);
  assert.equal(result.networkOperations, 16);
  assert.equal(page.navigations[0].url, searchUrl);
  const output = await readFile(path.join(directory, 'videos.csv'), 'utf8');
  assert.ok(output.includes(discoveredIds[0]));
  assert.ok(output.includes(discoveredIds[14]));
  assert.ok(!output.includes('invalid'));
  const { rows } = parseGeneratedCsv(output);
  const coverage = new Set(rows
    .filter((row) => row.expected_track === 'yes')
    .flatMap((row) => row.tags.split(';').filter(Boolean)));
  for (const tag of ['manual', 'asr', 'multi_language', 'has_vi', 'shorts']) {
    assert.ok(coverage.has(tag), `thiếu ${tag}`);
  }
});

test('prepare giữ Shorts ngắn khi không còn phương án nào khác', async (t) => {
  const { directory } = await makeDataset(t);
  const short40 = testId('y', 20);
  const seeds = [
    yesSeed(1, ['manual', 'multi_language', 'has_vi']),
    { id: short40, purpose: 'yes', hintTags: ['asr', 'shorts'], shorts: true },
  ];
  for (let index = 3; index <= 14; index += 1) {
    seeds.push(yesSeed(index, index % 2 ? ['manual'] : ['asr']));
  }
  seeds.push({ id: testId('c', 1), purpose: 'control', hintTags: [] });

  const scenarios = standardScenarios();
  scenarios.set(short40, { tracks: asrTracks('en'), duration: 40 });
  const page = new FakePage({ scenarios });

  const result = await prepare(page, directory, prepareOptions(seeds));
  const output = await readFile(path.join(directory, 'videos.csv'), 'utf8');
  const { rows } = parseGeneratedCsv(output);
  const shortsRow = rows.find((row) => row.video_ref.includes(short40));

  assert.equal(result.changed, true);
  assert.ok(shortsRow);
  assert.match(shortsRow.notes, /shorts_duration_below_60s/);
});

test('prepare từ chối template sai trước khi gọi mạng', async (t) => {
  const template = await readFile(new URL('./videos.template.csv', import.meta.url), 'utf8');
  const broken = template.replace('V15,no,no_captions,,\n', '');
  const { directory } = await makeDataset(t, broken);
  const page = new FakePage({ scenarios: standardScenarios() });

  await assert.rejects(
    prepare(page, directory, prepareOptions(standardSeeds())),
    (error) => error.code === 'invalid_template',
  );
  assert.equal(page.navigations.length, 0);
});

test('prepare dùng fallback html5 player và không bot-check khi status OK có mô tả nhạy cảm', async (t) => {
  const { directory } = await makeDataset(t);
  const seeds = standardSeeds();
  const scenarios = standardScenarios();
  scenarios.set(testId('y', 1), {
    tracks: manualTracks('en', 'vi', 'fr'),
    duration: 620,
    playerFallback: true,
    bodyText: 'Video description mentions a captcha tutorial and says the author is not a bot.',
  });
  const page = new FakePage({ scenarios });

  const result = await prepare(page, directory, prepareOptions(seeds));

  assert.equal(result.changed, true);
  assert.equal(result.selected.yes.length, 14);
});

test('prepare không nhận snapshot thiếu playabilityStatus OK là video hợp lệ', async (t) => {
  const { directory, template } = await makeDataset(t);
  const seeds = standardSeeds();
  const scenarios = standardScenarios();
  scenarios.set(testId('y', 1), {
    tracks: manualTracks('en', 'vi', 'fr'),
    duration: 620,
    status: '',
  });
  const page = new FakePage({ scenarios });

  await assert.rejects(
    prepare(page, directory, prepareOptions(seeds)),
    (error) => error.code === 'insufficient_samples' && error.details.yesCount === 13,
  );
  assert.equal(await readFile(path.join(directory, 'videos.csv'), 'utf8'), template);
});

test('prepare vẫn nhận bot-check từ banner lỗi player thực sự', async (t) => {
  const { directory, template } = await makeDataset(t);
  const scenarios = standardScenarios();
  scenarios.set(testId('y', 1), {
    tracks: manualTracks('en', 'vi', 'fr'),
    duration: 620,
    errorText: 'Sign in to confirm you are not a bot',
  });
  const page = new FakePage({ scenarios });

  await assert.rejects(
    prepare(page, directory, prepareOptions(standardSeeds())),
    (error) => error.code === 'bot_check',
  );
  assert.equal(page.navigations.length, 1);
  assert.equal(await readFile(path.join(directory, 'videos.csv'), 'utf8'), template);
});
