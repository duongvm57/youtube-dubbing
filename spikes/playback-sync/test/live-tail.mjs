import assert from "node:assert/strict";
import { chromium } from "playwright";
import { cueRatios, cueSlotS, sampleRate } from "../src/scenario.mjs";
import { syncRates } from "../src/scheduler.js";

const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
try {
  const page = await browser.newPage();
  await page.route("http://localhost/**", route => route.fulfill({ contentType: "text/html", body: "<title>PCM</title>" }));
  await page.goto("http://localhost/");
  console.log(`Chromium ${browser.version()}`);
  for (const speed of [1, 1.5]) {
    for (const ratio of [...cueRatios, 2.5]) {
      const duration = cueSlotS * ratio;
      const { audioRate, videoRate } = syncRates(cueSlotS, duration, speed);
      const frames = await page.evaluate(async ({ duration, audioRate, slot, sampleRate }) => {
        const ctx = new AudioContext({ sampleRate });
        const code = `
          class Monitor extends AudioWorkletProcessor {
            starts = [0, 0, 0];
            tails = [0, 0, 0];
            process(inputs) {
              for (let i = 0; i < 3; i++) {
                for (const x of inputs[i][0] || []) {
                  if (x > 0.25) this.starts[i]++;
                  if (x < -0.25) this.tails[i]++;
                }
              }
              if (inputs[3][0]?.some(x => x > 0)) {
                this.port.postMessage({ starts: this.starts, tails: this.tails });
                return false;
              }
              return true;
            }
          }
          registerProcessor("monitor", Monitor);`;
        const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
        try {
          await ctx.audioWorklet.addModule(url);
          await ctx.resume();
          const node = new AudioWorkletNode(ctx, "monitor", { numberOfInputs: 4 });
          node.connect(ctx.destination);
          const buffer = ctx.createBuffer(1, Math.round(duration * sampleRate), sampleRate);
          const marker = Math.round(0.02 * sampleRate);
          buffer.getChannelData(0).fill(0.5, 0, marker).fill(-0.5, -marker);
          const start = ctx.currentTime + 0.2;
          for (const i of [0, 1, 2]) {
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.playbackRate.value = audioRate;
            source.connect(node, 0, i);
            source.start(start + (i ? 0.1 : 0));
            if (i !== 2) source.stop(start + slot);
          }
          // End capture on the audio clock, not a main-thread timer.
          const done = ctx.createConstantSource();
          done.connect(node, 0, 3);
          done.start(start + duration / audioRate + 0.2);
          return await new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error("PCM timeout")), 8000);
            node.port.onmessage = e => {
              clearTimeout(timer);
              resolve(e.data);
            };
          });
        } finally {
          URL.revokeObjectURL(url);
          await ctx.close();
        }
      }, { duration, audioRate, slot: cueSlotS / videoRate, sampleRate });
      console.log(JSON.stringify({ speed, ratio, ...frames }));
      const expected = 0.02 * sampleRate / audioRate;
      assert.ok(frames.starts.every(n => Math.abs(n - expected) <= 2));
      const [aligned, delayed, natural] = frames.tails;
      assert.ok(Math.abs(natural - expected) <= 2);
      assert.equal(delayed, 0);
      assert.ok(ratio === 2.5 ? aligned === 0 : Math.abs(aligned - natural) <= 2);
    }
  }
} finally {
  await browser.close();
}
