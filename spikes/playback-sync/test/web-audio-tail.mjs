import assert from "node:assert/strict";
import { chromium } from "playwright";
import { cueRatios, cueSlotS, sampleRate } from "../src/scenario.mjs";
import { syncRates } from "../src/scheduler.js";

const cases = [];
for (const speed of [1, 1.5]) {
  for (const ratio of [...cueRatios, 2.5]) {
    const duration = cueSlotS * ratio;
    const { audioRate, videoRate } = syncRates(cueSlotS, duration, speed);
    cases.push({ speed, ratio, duration, audioRate, boundary: cueSlotS / videoRate });
  }
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const rows = await page.evaluate(async ({ cases, sampleRate }) => {
    const output = [];
    for (const { speed, ratio, duration, audioRate, boundary } of cases) {
      const late = 0.1;
      const length = Math.ceil((duration / audioRate + late + 0.1) * sampleRate);
      const ctx = new OfflineAudioContext(3, length, sampleRate);
      const merger = ctx.createChannelMerger(3);
      merger.connect(ctx.destination);
      const buffer = ctx.createBuffer(1, Math.round(duration * sampleRate), sampleRate);
      const samples = buffer.getChannelData(0);
      // Opposite polarities distinguish a missing tail from a missing clip.
      const marker = Math.round(0.02 * sampleRate);
      samples.fill(0.5, 0, marker);
      samples.fill(-0.5, samples.length - marker);
      for (const channel of [0, 1, 2]) {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = audioRate;
        source.connect(merger, 0, channel);
        source.start(channel === 0 ? 0 : late);
        if (channel !== 2) source.stop(boundary);
      }
      const rendered = await ctx.startRendering();
      const tails = [0, 1, 2].map(channel => {
        const pcm = rendered.getChannelData(channel);
        if (!pcm.some(x => x > 0.25)) throw new Error("Missing start marker");
        return pcm.reduce((n, x) => n + Number(x < -0.25), 0);
      });
      output.push({ speed, ratio, tails, expected: marker / audioRate,
        overrunMs: (duration / audioRate - boundary) * 1000 });
    }
    return output;
  }, { cases, sampleRate });
  for (const { speed, ratio, tails, expected, overrunMs } of rows) {
    const [aligned, lateCut, natural] = tails;
    const label = `speed=${speed} ratio=${ratio}`;
    assert.ok(Math.abs(natural - expected) <= 2, `${label}: incomplete natural tail`);
    assert.equal(lateCut, 0, `${label}: invalid delayed control`);
    assert.ok(ratio === 2.5 ? aligned === 0 : Math.abs(aligned - natural) <= 2,
      `${label}: unexpected boundary result`);
    console.log(`${label} tailFrames=${tails.join("/")} overrunMs=${overrunMs.toFixed(1)}`);
  }
  console.log(`Chromium ${browser.version()}: ${rows.length} cases, ${rows.length * 3} rendered channels`);
} finally {
  await browser.close();
}
