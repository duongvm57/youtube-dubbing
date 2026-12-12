import { open, readFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';

const VIDEO_FIELDS = ['case_id', 'expected_track', 'tags', 'video_ref', 'notes'];
const REQUIRED_COVERAGE_TAGS = ['manual', 'asr', 'multi_language', 'has_vi', 'shorts'];
const TAG_ORDER = ['manual', 'asr', 'multi_language', 'has_vi', 'shorts'];
const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

const DEFAULT_SEEDS = [
  { id: 'iG9CE55wbtY', purpose: 'yes', hintTags: ['manual', 'multi_language', 'has_vi'] },
  { id: 'M7lc1UVf-VE', purpose: 'yes', hintTags: ['asr'] },
  { id: 'arj7oStGLkU', purpose: 'yes', hintTags: ['manual', 'multi_language', 'has_vi'] },
  { id: '0e3GPea1Tyg', purpose: 'yes', hintTags: ['asr'] },
  { id: 'F0B7HDiY-10', purpose: 'yes', hintTags: ['asr', 'shorts'], shorts: true },
  { id: 'Ks-_Mh1QhMc', purpose: 'yes', hintTags: ['manual', 'multi_language', 'has_vi'] },
  { id: 'C0DPdy98e4c', purpose: 'yes', hintTags: ['asr'] },
  { id: 'iCvmsMzlF7o', purpose: 'yes', hintTags: ['manual', 'multi_language', 'has_vi'] },
  { id: 'dQw4w9WgXcQ', purpose: 'yes', hintTags: ['manual', 'multi_language'] },
  { id: 'qp0HIF3SfI4', purpose: 'yes', hintTags: ['manual', 'multi_language'] },
  { id: '9bZkp7q19f0', purpose: 'yes', hintTags: ['asr', 'multi_language'] },
  { id: 'sNhhvQGsMEc', purpose: 'yes', hintTags: ['manual', 'multi_language', 'has_vi'] },
  { id: '9pEe8K4PxfM', purpose: 'yes', hintTags: ['asr', 'shorts'], shorts: true },
  { id: 'kJQP7kiw5Fk', purpose: 'yes', hintTags: ['asr', 'multi_language'] },
  { id: 'QH2-TGUlwu4', purpose: 'control', hintTags: [] },
  { id: 'yU2Z9aPdn2E', purpose: 'yes', hintTags: ['manual', 'multi_language', 'has_vi'] },
  { id: 'JGwWNGJdvx8', purpose: 'yes', hintTags: ['asr', 'multi_language'] },
  { id: '60ItHLz5WEA', purpose: 'yes', hintTags: ['asr', 'multi_language'] },
  { id: 'e-ORhEE9VVg', purpose: 'yes', hintTags: ['asr', 'multi_language'] },
  { id: 'hTWKbfoikeg', purpose: 'yes', hintTags: ['asr', 'multi_language'] },
  { id: 'eKFT5E5A3jA', purpose: 'yes', hintTags: ['asr'] },
  { id: 'Z7dLU6fk9QY', purpose: 'yes', hintTags: ['manual', 'multi_language'] },
  { id: 'L_LUpnjgPso', purpose: 'control', hintTags: [] },
  { id: 'aqz-KE-bpKQ', purpose: 'control', hintTags: [] },
  { id: 'jNQXAC9IVRw', purpose: 'control', hintTags: [] },
];

const DEFAULT_DISCOVERY_SOURCES = [
  {
    name: 'ted-vietnamese-search',
    type: 'search',
    query: 'TED talk Vietnamese subtitles',
    purpose: 'yes',
    hintTags: ['manual', 'multi_language', 'has_vi'],
  },
  {
    name: 'mrbeast-shorts-channel',
    type: 'channel',
    url: 'https://www.youtube.com/@MrBeast/shorts',
    purpose: 'yes',
    hintTags: ['asr', 'shorts'],
    shorts: true,
  },
  {
    name: 'science-shorts-search',
    type: 'search',
    query: '#shorts science facts',
    purpose: 'yes',
    hintTags: ['asr', 'shorts'],
    shorts: true,
  },
  {
    name: 'english-talk-search',
    type: 'search',
    query: 'english technology talk presentation',
    purpose: 'yes',
    hintTags: ['asr'],
  },
  {
    name: 'ambient-control-search',
    type: 'search',
    query: 'fireplace crackling no talking 1 hour',
    purpose: 'control',
    hintTags: [],
  },
];

const DEFAULT_CONFIG = {
  maxNetworkOperations: 24,
  maxDiscoveryPages: 4,
  discoveryLinksPerPage: 12,
  navigationTimeoutMs: 15000,
  snapshotTimeoutMs: 5000,
  snapshotPollMs: 250,
  interCandidateDelayMs: 350,
  minShortsSeconds: 60,
  maxShortsUpgradeAttempts: 2,
};

class SamplePreparationError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'SamplePreparationError';
    this.code = code;
    this.details = details;
  }
}

function readPlayerSnapshot() {
  const player = document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
  let response = window.ytInitialPlayerResponse || null;
  if ((!response || !response.videoDetails) && player && typeof player.getPlayerResponse === 'function') {
    try {
      response = player.getPlayerResponse() || response;
    } catch {
    }
  }
  response = response || {};
  const videoDetails = response.videoDetails || {};
  const playability = response.playabilityStatus || {};
  const captions = response.captions && response.captions.playerCaptionsTracklistRenderer
    ? response.captions.playerCaptionsTracklistRenderer
    : null;
  const tracks = captions && Array.isArray(captions.captionTracks)
    ? captions.captionTracks.map((track) => ({
      languageCode: typeof track.languageCode === 'string' ? track.languageCode : '',
      kind: typeof track.kind === 'string' ? track.kind.toLowerCase() : '',
    }))
    : [];
  const bodyText = document.body && typeof document.body.innerText === 'string'
    ? document.body.innerText.toLowerCase()
    : '';
  let playabilityText = '';
  try {
    playabilityText = JSON.stringify(playability).toLowerCase();
  } catch {
  }
  const hasBotPhrase = (text) => text.includes("sign in to confirm you're not a bot")
    || text.includes('confirm you’re not a bot')
    || text.includes('not a bot')
    || text.includes('not a robot')
    || text.includes('unusual traffic')
    || text.includes('captcha');
  const errorSelectors = [
    'ytd-player-error-message-renderer',
    'yt-player-error-message-renderer',
    '#player-error-message',
    '.ytp-error',
    '.ytp-player-error',
    '[role="alert"]',
  ];
  const playerErrorText = Array.from(document.querySelectorAll(errorSelectors.join(',')))
    .map((element) => String(element.innerText || element.textContent || ''))
    .join('\n')
    .toLowerCase();
  const status = typeof playability.status === 'string' ? playability.status : '';
  const host = String(location.hostname || '').toLowerCase();
  return {
    href: String(location.href || ''),
    videoId: typeof videoDetails.videoId === 'string' ? videoDetails.videoId : '',
    durationSeconds: Number(videoDetails.lengthSeconds) || 0,
    isLive: Boolean(videoDetails.isLive || videoDetails.isLiveContent),
    playabilityStatus: status,
    playabilityReason: typeof playability.reason === 'string' ? playability.reason : '',
    captionTracks: tracks,
    botCheck: hasBotPhrase(playabilityText)
      || hasBotPhrase(playerErrorText)
      || (status !== 'OK' && hasBotPhrase(bodyText)),
    consent: host === 'consent.youtube.com' || bodyText.includes('before you continue to youtube'),
  };
}

function readVideoLinks() {
  const results = [];
  const seen = new Set();
  for (const anchor of Array.from(document.querySelectorAll('a[href]'))) {
    let url;
    try {
      url = new URL(anchor.getAttribute('href'), location.href);
    } catch {
      continue;
    }
    const host = url.hostname.replace(/\.$/, '').toLowerCase();
    if (host !== 'youtu.be' && host !== 'youtube.com' && !host.endsWith('.youtube.com')) {
      continue;
    }
    const parts = url.pathname.split('/').filter(Boolean);
    let videoId = '';
    let shorts = false;
    if (host === 'youtu.be') {
      videoId = parts[0] || '';
    } else if (url.pathname === '/watch') {
      videoId = url.searchParams.get('v') || '';
    } else if (parts[0] === 'shorts' && parts[1]) {
      videoId = parts[1];
      shorts = true;
    }
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId) || seen.has(videoId)) {
      continue;
    }
    seen.add(videoId);
    results.push({ videoId, shorts });
    if (results.length >= 80) {
      break;
    }
  }
  return results;
}

function parseCsv(text) {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < normalized.length; index += 1) {
    const character = normalized[index];
    if (quoted) {
      if (character === '"') {
        if (normalized[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += character;
      }
    } else if (character === '"' && cell === '') {
      quoted = true;
    } else if (character === ',') {
      row.push(cell);
      cell = '';
    } else if (character === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += character;
    }
  }
  row.push(cell);
  if (row.length > 1 || row[0] !== '') {
    rows.push(row);
  }
  return rows;
}

function csvEscape(value) {
  const text = String(value ?? '');
  if (!/[",\n\r]/.test(text)) {
    return text;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

function parseVideosCsv(text, csvPath) {
  const matrix = parseCsv(text);
  if (matrix.length === 0) {
    throw new SamplePreparationError('invalid_videos_csv', `${csvPath} trống`);
  }
  const header = matrix[0].map((value) => value.trim());
  const missing = VIDEO_FIELDS.filter((field) => !header.includes(field));
  const extra = header.filter((field) => !VIDEO_FIELDS.includes(field));
  if (missing.length || extra.length) {
    throw new SamplePreparationError('invalid_videos_csv', `${csvPath} sai schema`, { missing, extra });
  }
  return matrix.slice(1).map((values, index) => {
    if (values.length !== header.length) {
      throw new SamplePreparationError('invalid_videos_csv', `${csvPath}:${index + 2} sai số ô`);
    }
    const row = {};
    for (const field of VIDEO_FIELDS) {
      row[field] = (values[header.indexOf(field)] || '').trim();
    }
    return row;
  });
}

function validateTemplateRows(rows, csvPath) {
  if (rows.length !== 15) {
    throw new SamplePreparationError('invalid_template', `${csvPath} phải có đúng 15 case`);
  }
  const yesCount = rows.filter((row) => row.expected_track.toLowerCase() === 'yes').length;
  const noCount = rows.filter((row) => row.expected_track.toLowerCase() === 'no').length;
  if (yesCount !== 14 || noCount !== 1) {
    throw new SamplePreparationError('invalid_template', `${csvPath} phải có đúng 14 case yes và 1 case no trước khi preflight`);
  }
  const caseIds = new Set();
  for (const [index, row] of rows.entries()) {
    if (!row.case_id || caseIds.has(row.case_id)) {
      throw new SamplePreparationError('invalid_template', `${csvPath}:${index + 2} có case_id thiếu hoặc trùng`);
    }
    caseIds.add(row.case_id);
    if (!['yes', 'no'].includes(row.expected_track.toLowerCase())) {
      throw new SamplePreparationError('invalid_template', `${csvPath}:${index + 2} có expected_track sai`);
    }
  }
}

function serializeVideosCsv(rows) {
  const lines = [VIDEO_FIELDS.join(',')];
  for (const row of rows) {
    lines.push(VIDEO_FIELDS.map((field) => csvEscape(row[field])).join(','));
  }
  return `${lines.join('\n')}\n`;
}

function canonicalVideoId(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    return null;
  }
  const value = text.trim();
  if (YOUTUBE_VIDEO_ID.test(value)) {
    return value;
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return null;
  }
  const host = url.hostname.replace(/\.$/, '').toLowerCase();
  const parts = url.pathname.split('/').filter(Boolean);
  let candidate = '';
  if (host === 'youtu.be') {
    candidate = parts[0] || '';
  } else if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
    if (url.pathname === '/watch') {
      candidate = url.searchParams.get('v') || '';
    } else if (parts.length >= 2 && ['shorts', 'embed', 'live', 'v'].includes(parts[0])) {
      candidate = parts[1];
    }
  }
  return YOUTUBE_VIDEO_ID.test(candidate) ? candidate : null;
}

function isShortsUrl(text) {
  try {
    const url = new URL(text);
    const host = url.hostname.replace(/\.$/, '').toLowerCase();
    return (host === 'youtube.com' || host.endsWith('.youtube.com'))
      && url.pathname.split('/').filter(Boolean)[0] === 'shorts';
  } catch {
    return false;
  }
}

function baseLanguage(languageCode) {
  return String(languageCode || '').trim().toLowerCase().split('-')[0];
}

function blockedError(snapshot) {
  const status = String(snapshot.playabilityStatus || '').toLowerCase();
  const reason = String(snapshot.playabilityReason || '').toLowerCase();
  const text = `${status}\n${reason}`;
  if (snapshot.botCheck
    || text.includes("sign in to confirm you're not a bot")
    || text.includes('confirm you’re not a bot')
    || text.includes('unusual traffic')
    || text.includes('captcha')) {
    return new SamplePreparationError('bot_check', 'YouTube đang hiện bot-check; dừng preflight để tránh gọi thêm');
  }
  if (snapshot.consent) {
    return new SamplePreparationError('consent_required', 'YouTube đang ở màn consent; cần một trang signed_out đã qua consent');
  }
  return null;
}

function skipped(videoId, reason) {
  return { usable: false, videoId, reason };
}

function classifySnapshot(snapshot, candidate, order) {
  const blocked = blockedError(snapshot || {});
  if (blocked) {
    throw blocked;
  }
  if (!snapshot || !snapshot.videoId || snapshot.videoId !== candidate.id) {
    return skipped(candidate.id, 'player_response_missing_or_mismatched');
  }
  if (snapshot.playabilityStatus !== 'OK') {
    return skipped(candidate.id, snapshot.playabilityStatus ? `playability:${snapshot.playabilityStatus}` : 'playability_missing');
  }
  if (snapshot.isLive) {
    return skipped(candidate.id, 'live_content');
  }
  if (!Number.isFinite(snapshot.durationSeconds) || snapshot.durationSeconds <= 0) {
    return skipped(candidate.id, 'unknown_duration');
  }
  const tracks = Array.isArray(snapshot.captionTracks) ? snapshot.captionTracks : [];
  const tags = new Set();
  if (tracks.length > 0) {
    if (tracks.some((track) => String(track.kind || '') !== 'asr')) {
      tags.add('manual');
    }
    if (tracks.some((track) => String(track.kind || '') === 'asr')) {
      tags.add('asr');
    }
    const languages = new Set(tracks.map((track) => baseLanguage(track.languageCode)).filter(Boolean));
    if (languages.size > 1) {
      tags.add('multi_language');
    }
    if (languages.has('vi')) {
      tags.add('has_vi');
    }
  }
  const shorts = Boolean(candidate.shorts && isShortsUrl(snapshot.href));
  if (shorts) {
    tags.add('shorts');
  }
  return {
    usable: true,
    videoId: candidate.id,
    hasTrack: tracks.length > 0,
    tags,
    durationSeconds: snapshot.durationSeconds,
    shorts,
    source: candidate.source || 'seed',
    order,
  };
}

function coverageOf(candidates) {
  const coverage = new Set();
  for (const candidate of candidates) {
    for (const tag of candidate.tags) {
      coverage.add(tag);
    }
  }
  return coverage;
}

function requiredTagMask(candidate) {
  let mask = 0;
  for (const [index, tag] of REQUIRED_COVERAGE_TAGS.entries()) {
    if (candidate.tags.has(tag)) {
      mask |= 1 << index;
    }
  }
  return mask;
}

function betterSelectionState(candidate, incumbent) {
  if (!incumbent) {
    return true;
  }
  if (candidate.inadequateShorts !== incumbent.inadequateShorts) {
    return candidate.inadequateShorts < incumbent.inadequateShorts;
  }
  if (candidate.orderSum !== incumbent.orderSum) {
    return candidate.orderSum < incumbent.orderSum;
  }
  return candidate.indexes.join(',').localeCompare(incumbent.indexes.join(',')) < 0;
}

function selectSamples(preflights, minShortsSeconds) {
  const yes = preflights
    .filter((candidate) => candidate.hasTrack)
    .sort((left, right) => left.order - right.order);
  const controls = preflights
    .filter((candidate) => !candidate.hasTrack)
    .sort((left, right) => left.order - right.order);
  if (yes.length < 14 || controls.length === 0) {
    return null;
  }
  const fullMask = (1 << REQUIRED_COVERAGE_TAGS.length) - 1;
  const states = new Map([['0:0', { inadequateShorts: 0, orderSum: 0, indexes: [] }]]);
  for (const [index, candidate] of yes.entries()) {
    const mask = requiredTagMask(candidate);
    const inadequate = candidate.tags.has('shorts') && candidate.durationSeconds < minShortsSeconds ? 1 : 0;
    for (const [key, state] of [...states.entries()]) {
      const [countText, maskText] = key.split(':');
      const count = Number(countText);
      if (count >= 14) {
        continue;
      }
      const nextCount = count + 1;
      const nextMask = Number(maskText) | mask;
      const nextState = {
        inadequateShorts: state.inadequateShorts + inadequate,
        orderSum: state.orderSum + candidate.order,
        indexes: [...state.indexes, index],
      };
      const nextKey = `${nextCount}:${nextMask}`;
      if (betterSelectionState(nextState, states.get(nextKey))) {
        states.set(nextKey, nextState);
      }
    }
  }
  const best = states.get(`14:${fullMask}`);
  if (!best) {
    return null;
  }
  const ordered = best.indexes.map((index) => yes[index]).sort((left, right) => left.order - right.order);
  return {
    yes: ordered,
    control: controls[0],
    coverage: coverageOf(ordered),
  };
}

function snapshotUsable(snapshot) {
  return Boolean(snapshot && (snapshot.videoId || snapshot.playabilityStatus || snapshot.botCheck || snapshot.consent));
}

async function pause(page, milliseconds) {
  if (!milliseconds) {
    return;
  }
  if (page && typeof page.waitForTimeout === 'function') {
    await page.waitForTimeout(milliseconds);
    return;
  }
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitForSnapshot(page, config) {
  const deadline = Date.now() + config.snapshotTimeoutMs;
  let snapshot = await page.evaluate(readPlayerSnapshot);
  while (!snapshotUsable(snapshot) && Date.now() < deadline) {
    await pause(page, config.snapshotPollMs);
    snapshot = await page.evaluate(readPlayerSnapshot);
  }
  return snapshot;
}

async function waitForVideoLinks(page, config) {
  const deadline = Date.now() + config.snapshotTimeoutMs;
  let links = await page.evaluate(readVideoLinks);
  while (links.length === 0 && Date.now() < deadline) {
    await pause(page, config.snapshotPollMs);
    links = await page.evaluate(readVideoLinks);
  }
  return links;
}

function candidateUrl(candidate) {
  return candidate.shorts
    ? `https://www.youtube.com/shorts/${candidate.id}`
    : `https://www.youtube.com/watch?v=${candidate.id}`;
}

function discoveryUrl(source) {
  if (source.type === 'channel') {
    return source.url;
  }
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(source.query)}`;
}

function normalizeCandidate(seed, index, source) {
  return {
    id: seed.id || seed.videoId,
    purpose: seed.purpose || 'yes',
    hintTags: [...(seed.hintTags || [])],
    shorts: Boolean(seed.shorts),
    source: source || seed.source || 'seed',
  };
}

async function collectSamples(page, options) {
  const config = { ...DEFAULT_CONFIG, ...options };
  const seeds = (options.seeds || DEFAULT_SEEDS).map((seed, index) => normalizeCandidate(seed, index));
  const discoverySources = options.discoverySources || DEFAULT_DISCOVERY_SOURCES;
  const queue = [...seeds];
  const enqueued = new Set(queue.map((candidate) => candidate.id));
  const inspected = new Map();
  const preflights = [];
  const skippedCandidates = [];
  const usedDiscovery = new Set();
  let networkOperations = 0;
  let inspectionOrder = 0;

  async function inspectCandidate(candidate, navigate) {
    if (inspected.has(candidate.id)) {
      return inspected.get(candidate.id);
    }
    inspectionOrder += 1;
    const order = inspectionOrder;
    if (navigate) {
      try {
        await page.goto(candidateUrl(candidate), {
          waitUntil: 'domcontentloaded',
          timeout: config.navigationTimeoutMs,
        });
      } catch (error) {
        const result = skipped(candidate.id, `navigation:${error.message}`);
        inspected.set(candidate.id, result);
        skippedCandidates.push(result);
        return result;
      }
    }
    const snapshot = await waitForSnapshot(page, config);
    const result = classifySnapshot(snapshot, candidate, order);
    if (!result.usable) {
      skippedCandidates.push(result);
    } else {
      preflights.push(result);
    }
    inspected.set(candidate.id, result);
    return result;
  }

  async function runDiscovery(missingTags, needControl) {
    const source = chooseDiscoverySource(discoverySources, usedDiscovery, missingTags, needControl);
    if (!source || usedDiscovery.size >= config.maxDiscoveryPages || networkOperations >= config.maxNetworkOperations) {
      return false;
    }
    usedDiscovery.add(source.name);
    networkOperations += 1;
    try {
      await page.goto(discoveryUrl(source), {
        waitUntil: 'domcontentloaded',
        timeout: config.navigationTimeoutMs,
      });
    } catch {
      return false;
    }
    const guardSnapshot = await page.evaluate(readPlayerSnapshot);
    const blocked = blockedError(guardSnapshot || {});
    if (blocked) {
      throw blocked;
    }
    const discoveredLinks = await waitForVideoLinks(page, config);
    const shortsLinks = source.shorts ? discoveredLinks.filter((link) => link.shorts) : [];
    const links = source.shorts && shortsLinks.length ? shortsLinks : discoveredLinks;
    let added = 0;
    for (const link of links) {
      if (enqueued.has(link.videoId) || inspected.has(link.videoId)) {
        continue;
      }
      enqueued.add(link.videoId);
      queue.push(normalizeCandidate({
        id: link.videoId,
        purpose: source.purpose,
        hintTags: source.hintTags,
        shorts: Boolean(link.shorts),
      }, queue.length, source.name));
      added += 1;
      if (added >= config.discoveryLinksPerPage) {
        break;
      }
    }
    return added > 0;
  }

  const initialUrl = typeof page.url === 'function' ? page.url() : '';
  const initialVideoId = canonicalVideoId(initialUrl);
  const initialSeed = seeds.find((candidate) => candidate.id === initialVideoId);
  if (initialVideoId && initialSeed) {
    const candidate = normalizeCandidate({
      ...initialSeed,
      shorts: initialSeed.shorts || isShortsUrl(initialUrl),
    }, -1, 'current_page');
    await inspectCandidate(candidate, false);
  }

  let selection = selectSamples(preflights, config.minShortsSeconds);
  let shortsUpgradeInspections = 0;
  const needsShortsUpgrade = () => Boolean(selection && selection.yes.some((candidate) => (
    candidate.tags.has('shorts') && candidate.durationSeconds < config.minShortsSeconds
  )));
  const hasShortsUpgradePath = () => queue.some((candidate) => candidate.purpose === 'yes')
    || (usedDiscovery.size < Math.min(config.maxDiscoveryPages, discoverySources.length)
      && networkOperations < config.maxNetworkOperations);
  const selectionReady = () => {
    if (!selection) {
      return false;
    }
    if (!needsShortsUpgrade()) {
      return true;
    }
    return shortsUpgradeInspections >= config.maxShortsUpgradeAttempts || !hasShortsUpgradePath();
  };

  while (!selectionReady()) {
    const yes = preflights.filter((candidate) => candidate.hasTrack);
    const coverage = coverageOf(yes);
    const missingTags = new Set(REQUIRED_COVERAGE_TAGS.filter((tag) => !coverage.has(tag)));
    const upgradeShorts = selection && needsShortsUpgrade() && shortsUpgradeInspections < config.maxShortsUpgradeAttempts;
    if (upgradeShorts) {
      missingTags.add('shorts');
    }
    const needControl = !preflights.some((candidate) => !candidate.hasTrack);
    const queuedYesTags = new Set(queue.filter((candidate) => candidate.purpose === 'yes').flatMap((candidate) => candidate.hintTags));
    const queueHasControl = queue.some((candidate) => candidate.purpose === 'control');
    const queueCannotCover = !upgradeShorts
      && ([...missingTags].some((tag) => !queuedYesTags.has(tag)) || (needControl && !queueHasControl));
    if ((queue.length === 0 || queueCannotCover) && networkOperations < config.maxNetworkOperations) {
      const discovered = await runDiscovery(missingTags, needControl);
      if (discovered) {
        continue;
      }
    }
    const yesCount = preflights.filter((item) => item.hasTrack).length;
    let candidateIndex = 0;
    if (upgradeShorts) {
      const yesIndex = queue.findIndex((item) => item.purpose === 'yes');
      if (yesIndex >= 0) {
        candidateIndex = yesIndex;
      }
    } else if (needControl && yesCount >= 14) {
      const controlIndex = queue.findIndex((item) => item.purpose === 'control');
      if (controlIndex >= 0) {
        candidateIndex = controlIndex;
      }
    }
    const candidate = queue.splice(candidateIndex, 1)[0];
    if (!candidate) {
      break;
    }
    if (inspected.has(candidate.id) || networkOperations >= config.maxNetworkOperations) {
      continue;
    }
    networkOperations += 1;
    if (upgradeShorts && candidate.purpose === 'yes') {
      shortsUpgradeInspections += 1;
    }
    await inspectCandidate(candidate, true);
    await pause(page, config.interCandidateDelayMs);
    selection = selectSamples(preflights, config.minShortsSeconds);
  }

  if (!selection) {
    const yes = preflights.filter((candidate) => candidate.hasTrack);
    const coverage = coverageOf(yes);
    throw new SamplePreparationError('insufficient_samples', 'không đủ video preflight để chọn 14 có track, 1 control và đủ coverage', {
      yesCount: yes.length,
      controlCount: preflights.length - yes.length,
      missingCoverage: REQUIRED_COVERAGE_TAGS.filter((tag) => !coverage.has(tag)),
      networkOperations,
      skippedCount: skippedCandidates.length,
    });
  }
  return {
    selection,
    preflights,
    skippedCandidates,
    networkOperations,
    discoveryPages: usedDiscovery.size,
  };
}

function chooseDiscoverySource(sources, usedDiscovery, missingTags, needControl) {
  const unused = sources.filter((source) => !usedDiscovery.has(source.name));
  if (needControl) {
    const controlSource = unused.find((source) => source.purpose === 'control');
    if (controlSource) {
      return controlSource;
    }
  }
  for (const tag of missingTags) {
    const matching = unused.find((source) => source.purpose === 'yes' && (source.hintTags || []).includes(tag));
    if (matching) {
      return matching;
    }
  }
  return unused[0] || null;
}

function orderedTags(candidate) {
  if (!candidate.hasTrack) {
    return 'no_captions';
  }
  return TAG_ORDER.filter((tag) => candidate.tags.has(tag)).join(';');
}

function csvVideoUrl(candidate) {
  return candidate.shorts
    ? `https://www.youtube.com/shorts/${candidate.videoId}`
    : `https://www.youtube.com/watch?v=${candidate.videoId}`;
}

function noteFor(candidate, minShortsSeconds) {
  const parts = [
    `preflight_signed_out=${candidate.hasTrack ? 'track_present' : 'no_track'}`,
    `duration_s=${Math.round(candidate.durationSeconds)}`,
    `source=${String(candidate.source).replace(/[^A-Za-z0-9_-]+/g, '-')}`,
  ];
  if (candidate.shorts) {
    parts.push(`shorts_duration_s=${Math.round(candidate.durationSeconds)}`);
    if (candidate.durationSeconds < minShortsSeconds) {
      parts.push(`shorts_duration_below_${minShortsSeconds}s`);
    }
  }
  return parts.join(';');
}

function buildPreparedRows(templateRows, selection, minShortsSeconds) {
  const yesCaseRows = templateRows.filter((row) => row.expected_track.toLowerCase() === 'yes');
  const controlRows = templateRows.filter((row) => row.expected_track.toLowerCase() === 'no');
  if (yesCaseRows.length !== 14 || controlRows.length !== 1) {
    throw new SamplePreparationError('invalid_template', 'videos.csv phải có đúng 14 case yes và 1 case no trước khi preflight');
  }
  let yesIndex = 0;
  return templateRows.map((row) => {
    const candidate = row.expected_track.toLowerCase() === 'yes'
      ? selection.yes[yesIndex++]
      : selection.control;
    return {
      case_id: row.case_id,
      expected_track: row.expected_track,
      tags: orderedTags(candidate),
      video_ref: csvVideoUrl(candidate),
      notes: noteFor(candidate, minShortsSeconds),
    };
  });
}

function validatePreparedRows(rows) {
  const errors = [];
  if (rows.length !== 15) {
    errors.push(`có ${rows.length} case thay vì 15`);
  }
  const caseIds = new Set();
  const videoIds = new Set();
  for (const [index, row] of rows.entries()) {
    const line = index + 2;
    if (!row.case_id || caseIds.has(row.case_id)) {
      errors.push(`dòng ${line}: case_id thiếu hoặc trùng`);
    }
    caseIds.add(row.case_id);
    if (!['yes', 'no'].includes(row.expected_track.toLowerCase())) {
      errors.push(`dòng ${line}: expected_track sai`);
    }
    const videoId = canonicalVideoId(row.video_ref);
    if (!videoId) {
      errors.push(`dòng ${line}: video_ref thiếu hoặc không hợp lệ`);
    } else if (videoIds.has(videoId)) {
      errors.push(`dòng ${line}: video trùng`);
    } else {
      videoIds.add(videoId);
    }
  }
  const yesRows = rows.filter((row) => row.expected_track.toLowerCase() === 'yes');
  const noRows = rows.filter((row) => row.expected_track.toLowerCase() === 'no');
  if (yesRows.length !== 14 || noRows.length !== 1) {
    errors.push(`cần 14 yes và 1 no, hiện có ${yesRows.length}/${noRows.length}`);
  }
  const coverage = new Set(yesRows.flatMap((row) => row.tags.split(';').filter(Boolean)));
  for (const tag of REQUIRED_COVERAGE_TAGS) {
    if (!coverage.has(tag)) {
      errors.push(`thiếu coverage ${tag}`);
    }
  }
  return errors;
}

async function atomicWriteText(filePath, text) {
  const temporary = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`,
  );
  let handle;
  try {
    handle = await open(temporary, 'wx');
    await handle.writeFile(text, 'utf8');
    await handle.sync();
    await handle.close();
    handle = null;
    await rename(temporary, filePath);
  } finally {
    if (handle) {
      await handle.close().catch(() => {});
    }
    await unlink(temporary).catch((error) => {
      if (error && error.code !== 'ENOENT') {
        throw error;
      }
    });
  }
}

function assertPage(page) {
  if (!page || typeof page.goto !== 'function' || typeof page.evaluate !== 'function') {
    throw new TypeError('prepare cần một Playwright Page có goto và evaluate');
  }
}

export async function prepare(page, directory, options = {}) {
  assertPage(page);
  if (typeof directory !== 'string' || directory.trim() === '') {
    throw new TypeError('directory phải là đường dẫn string');
  }
  const config = { ...DEFAULT_CONFIG, ...options };
  const csvPath = path.join(directory, 'videos.csv');
  let originalText;
  try {
    originalText = await readFile(csvPath, 'utf8');
  } catch (error) {
    throw new SamplePreparationError('missing_videos_csv', `không đọc được ${csvPath}: ${error.message}`);
  }
  const templateRows = parseVideosCsv(originalText, csvPath);
  validateTemplateRows(templateRows, csvPath);
  if (templateRows.some((row) => row.video_ref !== '')) {
    return {
      changed: false,
      reason: 'existing_video_ref',
      csvPath,
      networkOperations: 0,
    };
  }

  const collected = await collectSamples(page, options);
  const rows = buildPreparedRows(templateRows, collected.selection, config.minShortsSeconds);
  const errors = validatePreparedRows(rows);
  if (errors.length) {
    throw new SamplePreparationError('invalid_selection', 'selection preflight không tạo được videos.csv hợp lệ', { errors });
  }
  const nextText = serializeVideosCsv(rows);
  const currentText = await readFile(csvPath, 'utf8');
  if (currentText !== originalText) {
    if (parseVideosCsv(currentText, csvPath).some((row) => row.video_ref !== '')) {
      return {
        changed: false,
        reason: 'existing_video_ref',
        csvPath,
        networkOperations: collected.networkOperations,
      };
    }
    throw new SamplePreparationError('concurrent_modification', 'videos.csv đổi trong lúc preflight; không ghi đè');
  }
  await atomicWriteText(csvPath, nextText);
  return {
    changed: true,
    csvPath,
    networkOperations: collected.networkOperations,
    discoveryPages: collected.discoveryPages,
    inspectedCount: collected.preflights.length + collected.skippedCandidates.length,
    skippedCount: collected.skippedCandidates.length,
    coverage: [...collected.selection.coverage].sort(),
    selected: {
      yes: collected.selection.yes.map((candidate) => candidate.videoId),
      control: collected.selection.control.videoId,
    },
  };
}
