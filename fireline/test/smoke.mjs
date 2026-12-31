import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
mkdirSync("shots", { recursive: true });
const url = "file://" + resolve("dist/index.html");
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const log = [];
for (const [name, opts] of [["desktop", { viewport: { width: 1100, height: 620 } }], ["mobile", { viewport: { width: 800, height: 380 }, hasTouch: true, isMobile: true }]]) {
  const page = await browser.newPage(opts);
  page.on("pageerror", (e) => log.push(`${name} PAGEERROR ${e.stack}`));
  page.on("console", (m) => m.type() === "error" && log.push(`${name} console ${m.text()}`));
  await page.goto(url);
  await page.getByText("ابدأ المعركة").waitFor({ timeout: 90000 }).catch((e) => log.push(name + " load: " + e.message));
  await page.screenshot({ path: `shots/${name}-menu.jpg`, type: "jpeg", quality: 70 });
  await page.getByText("ابدأ المعركة").click();
  await page.waitForTimeout(14000);
  await page.screenshot({ path: `shots/${name}-game.jpg`, type: "jpeg", quality: 70 });
  if (name === "desktop") {
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(8000);
    await page.keyboard.up("KeyW");
    await page.screenshot({ path: "shots/desktop-walk.jpg", type: "jpeg", quality: 70 });
    await page.waitForTimeout(25000);
    await page.screenshot({ path: "shots/desktop-later.jpg", type: "jpeg", quality: 70 });
  }
  await page.close();
}
await browser.close();
writeFileSync("shots/log.txt", log.join("\n") || "no errors");
console.log(log.join("\n") || "no errors");
