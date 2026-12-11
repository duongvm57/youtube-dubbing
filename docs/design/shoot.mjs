// Renders every screen state in shots.json to screens/*.png and fails on any console error.
// Usage: PLAYWRIGHT_CORE=/path/to/playwright-core CHROME=/path/to/chrome node docs/design/shoot.mjs [--check]
//   --check  only open each state and report console errors, write no PNG.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = await import(pathToFileURL(path.join(process.env.PLAYWRIGHT_CORE, "index.mjs")).href);
const shots = JSON.parse(await readFile(path.join(here, "shots.json"), "utf8"));
const checkOnly = process.argv.includes("--check");

const browser = await chromium.launch({ executablePath: process.env.CHROME });
let failures = 0;
for (const shot of shots) {
  const page = await browser.newPage({ viewport: shot.viewport, deviceScaleFactor: 1 });
  const errors = [];
  page.on("console", m => { if (m.type() === "error" || m.type() === "warning") errors.push(`${m.type()}: ${m.text()}`); });
  page.on("pageerror", e => errors.push(`pageerror: ${e.message}`));
  page.on("request", r => { if (!r.url().startsWith("file:") && !r.url().startsWith("data:")) errors.push(`network: ${r.url()}`); });
  await page.goto(pathToFileURL(path.join(here, shot.file)).href + (shot.query ? `?${shot.query}` : ""));
  await page.waitForLoadState("networkidle");
  if (!checkOnly) await page.screenshot({ path: path.join(here, "screens", shot.out), fullPage: !!shot.fullPage, animations: "disabled" });
  console.log(`${errors.length ? "FAIL" : "ok  "} ${shot.out}${errors.length ? "\n  " + errors.join("\n  ") : ""}`);
  failures += errors.length ? 1 : 0;
  await page.close();
}
await browser.close();
console.log(`${shots.length} states, ${failures} with console errors or network requests`);
process.exit(failures ? 1 : 0);
