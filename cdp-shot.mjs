// Screenshot + playtest driver for Starlight Drift via Chrome DevTools Protocol.
// No Playwright needed: talks to headless Chrome over its debugging port using
// Node's built-in WebSocket. Usage: node cdp-shot.mjs
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(ROOT, "screenshots");
const PORT = 9223;
const GAME = "file:///home/hatch/workspace/make-fun/space-exploration-game/game/index.html";
const POLICY = "/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt";
const SHA = "8097045f0459c96c4cdc76e3a1af4e0f43f640b4b59c43d6db35e3641c0264c6";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn("/opt/meta-chromium/chrome", [
  "--headless=new", "--no-sandbox", "--disable-gpu", "--mute-audio",
  "--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests",
  "--user-data-dir=/tmp/chrome-profile-shot",
  `--remote-debugging-port=${PORT}`,
  `--hatch-webgl-allowed-domains-file=${POLICY}`,
  `--hatch-webgl-allowed-domains-sha256=${SHA}`,
  "--window-size=1280,720", "about:blank",
], { stdio: "ignore" });

let target = null;
for (let i = 0; i < 30; i++) {
  await sleep(500);
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
    if (res.ok) break;
  } catch { /* not up yet */ }
}
// create a blank tab, then navigate with Page.navigate (avoids the
// Local Network Access block that /json/new trips on localhost URLs)
const put = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" });
target = await put.json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });

let id = 0;
const pending = new Map();
const errors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === "Runtime.exceptionThrown")
    errors.push("exception: " + JSON.stringify(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error")
    errors.push("console: " + m.params.args.map((a) => a.value || a.description).join(" "));
};
const send = (method, params = {}) => new Promise((res) => {
  const i = ++id; pending.set(i, res);
  ws.send(JSON.stringify({ id: i, method, params }));
});
const evalJs = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error("eval failed: " + JSON.stringify(r.result.exceptionDetails));
  return r.result?.result?.value;
};
const shot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(SHOTS, name), Buffer.from(r.result.data, "base64"));
  console.log("wrote", name);
};

await send("Runtime.enable");
await send("Page.enable");
await send("Page.navigate", { url: GAME });
await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await sleep(1500);
await shot("1-title.png");

await evalJs(`document.getElementById("startBtn").click()`);
await sleep(400);
// hold W to thrust forward
await send("Input.dispatchKeyEvent", { type: "keyDown", key: "w", code: "KeyW", windowsVirtualKeyCode: 87 });
await sleep(2400);
await send("Input.dispatchKeyEvent", { type: "keyUp", key: "w", code: "KeyW", windowsVirtualKeyCode: 87 });
await sleep(400);
await shot("2-gameplay.png");

// Click the nearest on-screen unscanned planet to autopilot to it and scan it.
// If none is on screen, click the screen edge toward the nearest one first.
async function screenTarget() {
  return await evalJs(`(() => { const d = window.__drift; const s = d.ship;
    let best = null, bd = 1e9, bestOn = null, bdOn = 1e9;
    for (const p of d.planets) { if (p.found) continue;
      const dist = Math.hypot(p.x - s.x, p.y - s.y);
      const sx = p.x - (s.x - 640), sy = p.y - (s.y - 360);
      if (dist < bd) { bd = dist; best = { x: sx, y: sy, name: p.name }; }
      if (sx > 90 && sx < 1190 && sy > 90 && sy < 630 && dist < bdOn) { bdOn = dist; bestOn = { x: sx, y: sy, name: p.name }; }
    }
    if (bestOn) return { click: bestOn, name: bestOn.name };
    if (!best) return null;
    const cx = Math.max(90, Math.min(1190, best.x)), cy = Math.max(90, Math.min(630, best.y));
    return { click: { x: cx, y: cy, name: best.name + " (edge)" }, name: best.name }; })()`);
}
let target1 = null;
for (let attempt = 0; attempt < 3; attempt++) {
  target1 = await screenTarget();
  if (!target1) break;
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: target1.click.x, y: target1.click.y, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: target1.click.x, y: target1.click.y, button: "left", clickCount: 1 });
  await sleep(6000);
  const f = await evalJs(`window.__drift.found`);
  if (f > 0) break;
}
console.log("autopilot target:", JSON.stringify(target1));
const st = await evalJs(`({ state: window.__drift.state, found: window.__drift.found, score: window.__drift.score, fuel: Math.round(window.__drift.fuel), hull: Math.round(window.__drift.hull) })`);
console.log("state after playtest:", JSON.stringify(st));
await shot("3-discovery.png");

await send("Input.dispatchKeyEvent", { type: "keyDown", key: "h", code: "KeyH", windowsVirtualKeyCode: 72 });
await send("Input.dispatchKeyEvent", { type: "keyUp", key: "h", code: "KeyH", windowsVirtualKeyCode: 72 });
await sleep(500);
await shot("4-help.png");

console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "NO CONSOLE/PAGE ERRORS");
ws.close();
chrome.kill();
process.exit(0);
