// Starlight Drift — an original space exploration game.
// Fully offline: no network, no external assets. All art is canvas-drawn,
// all sound is synthesized with WebAudio.
"use strict";

const cv = document.getElementById("game");
const ctx = cv.getContext("2d");
const W = 1280, H = 720;
const mm = document.getElementById("minimap");
const mmx = mm.getContext("2d");

// ---------- deterministic RNG ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261204);
const rand = (a, b) => a + rng() * (b - a);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const TAU = Math.PI * 2;

// ---------- world ----------
const SYSTEMS = [
  { name: "AURORA REACH", cx: 0,     cy: 0, star: "#ffd27a", starR: 90 },
  { name: "VELA DEEP",    cx: 6000,  cy: 0, star: "#8fd8ff", starR: 80 },
  { name: "KESTREL EXPANSE", cx: 12000, cy: 0, star: "#ff9db0", starR: 100 },
];
const PLANET_TYPES = [
  { type: "Ocean world",   color: "#3fa7d6", ring: false },
  { type: "Desert world",  color: "#d9a05b", ring: false },
  { type: "Ice world",     color: "#cfe8ff", ring: false },
  { type: "Gas giant",     color: "#c98fd6", ring: true },
  { type: "Volcanic world", color: "#e05b3a", ring: false },
  { type: "Jungle world",  color: "#5fae5f", ring: false },
];
const WONDERS = [
  { name: "The Glass Sea",   note: "a sea of frozen light that rings like a bell" },
  { name: "Ember Choir",     note: "volcanoes that erupt in perfect harmony" },
  { name: "Silent Monolith", note: "a black slab older than its star, humming one note" },
  { name: "Coral Nebula Reef", note: "a reef of living crystal in the dark" },
  { name: "The Frozen Bell", note: "an ice moon that tolls when the solar wind hits" },
  { name: "Aurora Spire",    note: "a mountain of light that never sets" },
];
const PLANET_NAMES = ["Thessa", "Korvain", "Lumen", "Ostara", "Pyrrhos", "Nerys",
  "Caldor", "Ilyssa", "Boreas", "Zephra", "Mirell", "Tarkin"];

const planets = [];
const asteroids = [];
const nodes = [];
const stations = [];
const gates = [];
let wonderIdx = 0, nameIdx = 0;

SYSTEMS.forEach((s, si) => {
  const n = 4;
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * TAU + rand(-0.4, 0.4);
    const dist = rand(480, 1350);
    const t = PLANET_TYPES[Math.floor(rng() * PLANET_TYPES.length)];
    const isWonder = wonderIdx < WONDERS.length && rng() < 0.55;
    const w = isWonder ? WONDERS[wonderIdx++] : null;
    planets.push({
      sys: si, x: s.cx + Math.cos(ang) * dist, y: s.cy + Math.sin(ang) * dist,
      r: rand(30, 62), color: t.color, ring: t.ring, type: t.type,
      name: w ? w.name : PLANET_NAMES[nameIdx++ % PLANET_NAMES.length],
      note: w ? w.note : "", wonder: !!w, found: false, scanT: 0,
      orbit: dist, orbitA: ang, orbitSpd: rand(0.008, 0.02) * (rng() < 0.5 ? 1 : -1),
    });
  }
  stations.push({ sys: si, x: s.cx + 260, y: s.cy + 300, r: 46 });
  for (let i = 0; i < 12; i++) {
    const a = rand(0, TAU), d = rand(300, 1700);
    asteroids.push({ sys: si, x: s.cx + Math.cos(a) * d, y: s.cy + Math.sin(a) * d,
      r: rand(10, 26), vx: rand(-12, 12), vy: rand(-12, 12), rot: rand(0, TAU),
      vr: rand(-0.4, 0.4), verts: Array.from({ length: 8 }, () => rand(0.7, 1.15)) });
  }
  for (let i = 0; i < 8; i++) {
    const a = rand(0, TAU), d = rand(350, 1600);
    nodes.push({ sys: si, x: s.cx + Math.cos(a) * d, y: s.cy + Math.sin(a) * d,
      kind: pick(["Helium-3", "Titanium", "Xenocrystal"]), taken: false,
      pulse: rand(0, TAU) });
  }
});
gates.push({ x: 3000, y: 0, to: 1, r: 95 });
gates.push({ x: 9000, y: 0, to: 2, r: 95 });

const RES = { "Helium-3": { color: "#7ee0ff", cr: 5 }, "Titanium": { color: "#c9d4e8", cr: 15 },
  "Xenocrystal": { color: "#ff9df5", cr: 40 } };

// starfield (screen-space parallax)
const stars = [];
for (let i = 0; i < 260; i++)
  stars.push({ x: rng() * W, y: rng() * H, z: rand(0.15, 0.6), s: rand(0.6, 2.2) });

// ---------- state ----------
const ship = { x: 520, y: 480, vx: 0, vy: 0, angle: -Math.PI / 2, hull: 100, fuel: 100 };
let state = "title"; // title | playing | paused | won | lost
let score = 0, credits = 0, found = 0, elapsed = 0, shake = 0, warpFlash = 0;
let waypoint = null, target = null, scanTarget = null, visited = [true, false, false];
let logLines = [], particles = [], hint = "", hintT = 0, warpCd = 0, dockT = 0;
let keys = {};
let muted = false;

function log(msg, gold) {
  logLines.push({ msg, gold: !!gold });
  if (logLines.length > 5) logLines.shift();
  document.getElementById("log").innerHTML =
    logLines.map(l => `<div class="${l.gold ? "gold" : ""}">${l.msg}</div>`).join("");
}
function setHint(msg, secs) { hint = msg; hintT = secs || 5;
  document.getElementById("hint").textContent = msg; }
function addScore(n, why) { score += n; }

// ---------- audio (procedural WebAudio, no files) ----------
let AC = null, thrustGain = null;
function audio() {
  if (!AC) {
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      const buf = AC.createBuffer(1, AC.sampleRate * 1, AC.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = AC.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 320;
      thrustGain = AC.createGain(); thrustGain.gain.value = 0;
      src.connect(f); f.connect(thrustGain); thrustGain.connect(AC.destination); src.start();
    } catch (e) { AC = null; }
  }
  if (AC && AC.state === "suspended") AC.resume();
  return AC;
}
function tone(freq, dur, type, vol, slide) {
  if (muted || !audio()) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type || "sine"; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(vol || 0.12, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur);
}
const sfx = {
  pickup() { tone(660, 0.12, "sine", 0.12); setTimeout(() => tone(990, 0.14, "sine", 0.1), 70); },
  scan() { tone(440, 0.3, "triangle", 0.1, 880); },
  discover() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.25, "sine", 0.11), i * 90)); },
  warp() { tone(180, 0.7, "sawtooth", 0.09, 1400); },
  hit() { tone(110, 0.2, "square", 0.14, 60); },
  dock() { tone(392, 0.15, "sine", 0.1); setTimeout(() => tone(523, 0.2, "sine", 0.1), 120); },
  click() { tone(700, 0.06, "square", 0.06); },
};

// ---------- input ----------
const GAME_KEYS = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "];
window.addEventListener("keydown", (e) => {
  if (GAME_KEYS.includes(e.key)) e.preventDefault();
  keys[e.key.toLowerCase()] = true;
  if (state === "title" && (e.key === "Enter" || e.key === " ")) startGame();
  else if (state === "playing" && e.key.toLowerCase() === "p") pauseGame();
  else if (state === "paused" && e.key.toLowerCase() === "p") resumeGame();
  else if (e.key.toLowerCase() === "h") toggleHelp();
  else if (e.key.toLowerCase() === "m") { muted = !muted; log(muted ? "Sound muted." : "Sound on."); }
  else if (e.key.toLowerCase() === "r" && state !== "title") restart();
  else if (e.key.toLowerCase() === "e" && state === "playing") tryScan();
});
window.addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });
cv.addEventListener("click", (e) => {
  if (state !== "playing") return;
  audio();
  const r = cv.getBoundingClientRect();
  const sx = (e.clientX - r.left) * (W / r.width), sy = (e.clientY - r.top) * (H / r.height);
  const cam = camera();
  const wx = cam.x + sx, wy = cam.y + sy;
  // clicked a planet?
  const p = planets.find(p => Math.hypot(p.x - wx, p.y - wy) < p.r + 26);
  if (p) {
    target = p; waypoint = { x: p.x, y: p.y };
    setHint("Course set: " + p.name + " — auto-scanning on arrival.", 4);
    sfx.click(); return;
  }
  waypoint = { x: wx, y: wy }; target = null;
  setHint("Course set.", 2); sfx.click();
});
cv.addEventListener("contextmenu", (e) => { e.preventDefault(); waypoint = null; target = null; });

function camera() { return { x: ship.x - W / 2, y: ship.y - H / 2 }; }
function sysOf(x) { return x < 3000 ? 0 : x < 9000 ? 1 : 2; }

// ---------- flow ----------
function startGame() {
  audio(); sfx.click();
  document.getElementById("title").classList.add("hidden");
  document.getElementById("end").classList.add("hidden");
  state = "playing";
  log("Launched from Aurora Station. Survey all 12 planets.");
  setHint("Fly to a glowing planet — press E to scan it.", 6);
}
function restart() {
  Object.assign(ship, { x: 520, y: 480, vx: 0, vy: 0, angle: -Math.PI / 2, hull: 100, fuel: 100 });
  score = 0; credits = 0; found = 0; elapsed = 0; logLines = [];
  waypoint = null; target = null; scanTarget = null; visited = [true, false, false];
  planets.forEach(p => { p.found = false; p.scanT = 0; });
  nodes.forEach(n => n.taken = false);
  document.getElementById("log").innerHTML = "";
  document.getElementById("end").classList.add("hidden");
  document.getElementById("title").classList.add("hidden");
  document.getElementById("help").classList.add("hidden");
  state = "playing";
  log("New survey launched from Aurora Station.");
}
function pauseGame() { state = "paused"; setHint("Paused — press P to resume.", 999); }
function resumeGame() { state = "playing"; setHint("", 0); document.getElementById("hint").textContent = ""; }
function toggleHelp() {
  const h = document.getElementById("help");
  if (state === "playing") { h.classList.remove("hidden"); state = "paused"; }
  else if (state === "paused" && !h.classList.contains("hidden")) {
    h.classList.add("hidden"); state = "playing";
  }
}
function endGame(won) {
  state = won ? "won" : "lost";
  document.getElementById("endTitle").textContent = won ? "SURVEY COMPLETE" : "SHIP LOST";
  document.getElementById("endText").textContent = won
    ? `All 12 planets surveyed in ${Math.floor(elapsed / 60)}m ${Math.floor(elapsed % 60)}s. Final score ${score}, ${credits} credits banked. The Drift is mapped — nicely flown, Captain.`
    : `Hull integrity reached zero with ${found}/12 planets surveyed and a score of ${score}. The rescue tug is on its way — press Fly Again to retry.`;
  document.getElementById("end").classList.remove("hidden");
  if (won) sfx.discover();
}
document.getElementById("startBtn").addEventListener("click", startGame);
document.getElementById("againBtn").addEventListener("click", restart);
document.getElementById("closeHelp").addEventListener("click", () => {
  document.getElementById("help").classList.add("hidden");
  if (state === "paused") state = "playing";
});

// ---------- actions ----------
function tryScan() {
  if (scanTarget) return;
  let best = null, bd = 240;
  for (const p of planets) {
    if (p.found) continue;
    const d = Math.hypot(p.x - ship.x, p.y - ship.y) - p.r;
    if (d < bd) { bd = d; best = p; }
  }
  if (best) { scanTarget = best; sfx.scan(); }
  else setHint("No unscanned planet in range — fly closer to a glowing world.", 3);
}
function discover(p) {
  p.found = true; found++;
  const pts = p.wonder ? 300 : 150;
  addScore(pts);
  log(`Discovered ${p.name} — ${p.type}${p.note ? ": " + p.note : ""} (+${pts})`, p.wonder);
  sfx.discover();
  burst(p.x, p.y, p.color, 26);
  if (found >= planets.length) endGame(true);
}
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, s = rand(40, 220);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.4, 1), color });
  }
}

// ---------- update ----------
function update(dt) {
  elapsed += dt;
  if (hintT > 0) { hintT -= dt; if (hintT <= 0) document.getElementById("hint").textContent = ""; }
  if (warpCd > 0) warpCd -= dt;
  if (warpFlash > 0) warpFlash -= dt * 2;
  if (shake > 0) shake -= dt * 30;

  // steering
  const left = keys["a"] || keys["arrowleft"], right = keys["d"] || keys["arrowright"];
  const thrustKey = keys["w"] || keys["arrowup"];
  const brake = keys["s"] || keys[" "] || keys["arrowdown"];
  let thrusting = false;
  if (waypoint) {
    const dx = waypoint.x - ship.x, dy = waypoint.y - ship.y, d = Math.hypot(dx, dy);
    if (d < 46) { waypoint = null; }
    else {
      const want = Math.atan2(dy, dx);
      let diff = want - ship.angle;
      while (diff > Math.PI) diff -= TAU; while (diff < -Math.PI) diff += TAU;
      ship.angle += Math.max(-2.6 * dt, Math.min(2.6 * dt, diff));
      if (Math.abs(diff) < 0.7 && ship.fuel > 0) thrusting = true;
      if (target && d < target.r + 190 && !target.found && !scanTarget) { scanTarget = target; sfx.scan(); }
    }
  }
  if (left) ship.angle -= 3.2 * dt;
  if (right) ship.angle += 3.2 * dt;
  if (thrustKey && ship.fuel > 0) thrusting = true;
  if (thrusting) {
    ship.vx += Math.cos(ship.angle) * 260 * dt;
    ship.vy += Math.sin(ship.angle) * 260 * dt;
    ship.fuel = Math.max(0, ship.fuel - 5 * dt);
    if (Math.random() < 0.6) particles.push({ x: ship.x - Math.cos(ship.angle) * 16,
      y: ship.y - Math.sin(ship.angle) * 16, vx: -Math.cos(ship.angle) * 60 + rand(-20, 20),
      vy: -Math.sin(ship.angle) * 60 + rand(-20, 20), life: 0.35, color: "#ffb347" });
  }
  if (brake) { ship.vx *= Math.pow(0.12, dt); ship.vy *= Math.pow(0.12, dt); }
  ship.vx *= Math.pow(0.4, dt); ship.vy *= Math.pow(0.4, dt);
  const spd = Math.hypot(ship.vx, ship.vy), max = 420;
  if (spd > max) { ship.vx *= max / spd; ship.vy *= max / spd; }
  ship.x += ship.vx * dt; ship.y += ship.vy * dt;
  ship.x = Math.max(-1600, Math.min(13600, ship.x));
  ship.y = Math.max(-1900, Math.min(1900, ship.y));
  if (thrustGain) thrustGain.gain.value = (!muted && thrusting) ? 0.05 : 0;

  // planets drift on their orbits (slow, visual)
  for (const p of planets) {
    p.orbitA += p.orbitSpd * dt;
    p.x = SYSTEMS[p.sys].cx + Math.cos(p.orbitA) * p.orbit;
    p.y = SYSTEMS[p.sys].cy + Math.sin(p.orbitA) * p.orbit;
  }
  for (const a of asteroids) {
    a.x += a.vx * dt; a.y += a.vy * dt; a.rot += a.vr * dt;
    if (a.x < SYSTEMS[a.sys].cx - 1800) a.x += 3600; if (a.x > SYSTEMS[a.sys].cx + 1800) a.x -= 3600;
    if (a.y < -1800) a.y += 3600; if (a.y > 1800) a.y -= 3600;
  }

  // scanning
  if (scanTarget) {
    const d = Math.hypot(scanTarget.x - ship.x, scanTarget.y - ship.y) - scanTarget.r;
    if (d > 260 || scanTarget.found) { scanTarget = null; }
    else {
      scanTarget.scanT += dt;
      if (scanTarget.scanT > 1.2) { const p = scanTarget; scanTarget = null; p.scanT = 0; discover(p); }
    }
  }

  // planet collision (soft bounce)
  for (const p of planets) {
    const d = Math.hypot(p.x - ship.x, p.y - ship.y);
    if (d < p.r + 12) {
      const nx = (ship.x - p.x) / d, ny = (ship.y - p.y) / d;
      ship.x = p.x + nx * (p.r + 12); ship.y = p.y + ny * (p.r + 12);
      const dot = ship.vx * nx + ship.vy * ny;
      if (dot < 0) {
        ship.vx -= 1.6 * dot * nx; ship.vy -= 1.6 * dot * ny;
        if (-dot > 120) { ship.hull -= 3; shake = 8; sfx.hit(); log("Hull scraped on " + p.name + " (-3)."); }
      }
    }
  }
  // asteroids
  for (const a of asteroids) {
    const d = Math.hypot(a.x - ship.x, a.y - ship.y);
    if (d < a.r + 11) {
      const nx = (ship.x - a.x) / d, ny = (ship.y - a.y) / d;
      ship.x = a.x + nx * (a.r + 11); ship.y = a.y + ny * (a.r + 11);
      ship.vx = nx * 160 + a.vx; ship.vy = ny * 160 + a.vy;
      ship.hull -= 8; shake = 14; sfx.hit();
      log("Asteroid impact! Hull -8.");
      burst(ship.x, ship.y, "#ff8a5c", 14);
    }
  }
  // resource nodes
  for (const n of nodes) {
    if (n.taken) continue;
    if (Math.hypot(n.x - ship.x, n.y - ship.y) < 30) {
      n.taken = true; credits += RES[n.kind].cr; addScore(10);
      log(`Collected ${n.kind} (+${RES[n.kind].cr} cr, +10 score).`);
      sfx.pickup(); burst(n.x, n.y, RES[n.kind].color, 12);
    }
  }
  // stations: dock to refuel + repair
  let docked = false;
  for (const s of stations) {
    if (Math.hypot(s.x - ship.x, s.y - ship.y) < s.r + 60) {
      docked = true;
      if (ship.fuel < 100 || ship.hull < 100) {
        ship.fuel = Math.min(100, ship.fuel + 22 * dt);
        ship.hull = Math.min(100, ship.hull + 6 * dt);
        dockT += dt;
        if (dockT > 2) { dockT = 0; sfx.dock(); }
      }
      if (Math.hypot(ship.vx, ship.vy) > 60) { ship.vx *= 0.9; ship.vy *= 0.9; }
    }
  }
  // warp gates: the ring between two systems carries you both ways
  if (warpCd <= 0) {
    for (const g of gates) {
      if (g.back) continue;
      if (Math.hypot(g.x - ship.x, g.y - ship.y) >= g.r) continue;
      const here = sysOf(ship.x);
      let dest = -1;
      if (here === g.to - 1) dest = g.to;        // flying forward
      else if (here === g.to) dest = g.to - 1;   // flying back
      if (dest < 0) continue;
      const to = SYSTEMS[dest];
      ship.x = to.cx + 520; ship.y = 480; ship.vx = 0; ship.vy = 0;
      warpCd = 3; warpFlash = 1; sfx.warp();
      if (!visited[dest]) {
        visited[dest] = true; addScore(100);
        log(`Warped to ${to.name} — first visit (+100).`, true);
      } else log("Warped to " + to.name + ".");
      waypoint = null; target = null;
      break;
    }
  }
  // particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt;
    if (pt.life <= 0) particles.splice(i, 1);
  }
  // system name + fail states
  const si = sysOf(ship.x);
  document.getElementById("systemName").textContent = SYSTEMS[si].name;
  if (ship.hull <= 0) { ship.hull = 0; endGame(false); }
  if (ship.fuel <= 0 && Math.hypot(ship.vx, ship.vy) < 8 && !docked) {
    setHint("Out of fuel and drifting — press R to restart the survey.", 999);
  }
  // HUD
  document.getElementById("hull").textContent = Math.ceil(ship.hull);
  document.getElementById("fuel").textContent = Math.ceil(ship.fuel);
  document.getElementById("credits").textContent = credits;
  document.getElementById("score").textContent = score;
  document.getElementById("found").textContent = found + "/12";
}

// ---------- render ----------
function draw() {
  const cam = camera();
  const shx = shake > 0 ? rand(-shake, shake) * 0.4 : 0;
  const shy = shake > 0 ? rand(-shake, shake) * 0.4 : 0;
  ctx.save();
  ctx.translate(-cam.x + shx, -cam.y + shy);

  // background
  ctx.fillStyle = "#050816";
  ctx.fillRect(cam.x, cam.y, W, H);
  for (const s of stars) {
    const px = cam.x + ((s.x - cam.x * s.z) % W + W) % W;
    const py = cam.y + ((s.y - cam.y * s.z) % H + H) % H;
    ctx.globalAlpha = 0.35 + s.z;
    ctx.fillStyle = "#cfe0ff";
    ctx.fillRect(px, py, s.s, s.s);
  }
  ctx.globalAlpha = 1;

  // warp gates
  for (const g of gates) {
    if (g.back) continue;
    ctx.strokeStyle = "#7ee0ff"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = "rgba(126,224,255,.35)"; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(g.x, g.y, g.r + 8, elapsed * 0.5, elapsed * 0.5 + 4.2); ctx.stroke();
    ctx.fillStyle = "#bfefff"; ctx.font = "bold 15px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("WARP GATE", g.x, g.y - g.r - 12);
  }

  // orbit lines + planets
  for (const p of planets) {
    ctx.strokeStyle = "rgba(120,150,220,.14)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(SYSTEMS[p.sys].cx, SYSTEMS[p.sys].cy, p.orbit, 0, TAU); ctx.stroke();
  }
  for (const s of SYSTEMS) {
    const g = ctx.createRadialGradient(s.cx, s.cy, 10, s.cx, s.cy, s.starR * 3.2);
    g.addColorStop(0, s.star); g.addColorStop(0.25, s.star + "66"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(s.cx, s.cy, s.starR * 3.2, 0, TAU); ctx.fill();
    ctx.fillStyle = s.star;
    ctx.beginPath(); ctx.arc(s.cx, s.cy, s.starR * 0.55, 0, TAU); ctx.fill();
    ctx.fillStyle = "#dfe8ff"; ctx.font = "bold 14px sans-serif"; ctx.textAlign = "center";
    ctx.fillText(s.name, s.cx, s.cy - s.starR - 18);
  }
  for (const p of planets) {
    const g = ctx.createRadialGradient(p.x - p.r * 0.3, p.y - p.r * 0.3, p.r * 0.1, p.x, p.y, p.r);
    g.addColorStop(0, "#ffffff"); g.addColorStop(0.25, p.color); g.addColorStop(1, "#0a0f24");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
    if (p.ring) {
      ctx.strokeStyle = "rgba(220,200,255,.55)"; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r * 1.7, p.r * 0.45, -0.4, 0, TAU); ctx.stroke();
    }
    if (!p.found) {
      ctx.strokeStyle = `rgba(255,217,122,${0.55 + 0.35 * Math.sin(elapsed * 3 + p.x)})`;
      ctx.lineWidth = 2.5; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 12, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.fillStyle = "#eaf2ff"; ctx.font = "bold 14px sans-serif"; ctx.textAlign = "center";
    ctx.fillText(p.name + (p.wonder ? " ✦" : ""), p.x, p.y - p.r - 16);
    ctx.fillStyle = "#9fb2dd"; ctx.font = "12px sans-serif";
    ctx.fillText(p.found ? "SURVEYED ✓" : p.type, p.x, p.y + p.r + 18);
    if (scanTarget === p) {
      const frac = p.scanT / 1.2;
      ctx.strokeStyle = "#7ee0ff"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 22, -Math.PI / 2, -Math.PI / 2 + frac * TAU); ctx.stroke();
      ctx.fillStyle = "#bfefff"; ctx.font = "bold 13px sans-serif";
      ctx.fillText("SCANNING… " + Math.round(frac * 100) + "%", p.x, p.y - p.r - 34);
    }
  }
  // stations
  for (const s of stations) {
    ctx.strokeStyle = "#9fe8c0"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.stroke();
    ctx.fillStyle = "#123524";
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r - 8, 0, TAU); ctx.fill();
    ctx.fillStyle = "#9fe8c0"; ctx.font = "bold 12px sans-serif"; ctx.textAlign = "center";
    ctx.fillText("STATION", s.x, s.y - s.r - 10);
    ctx.fillText("dock to refuel", s.x, s.y + s.r + 16);
  }
  // asteroids
  ctx.fillStyle = "#8a7f74";
  for (const a of asteroids) {
    ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.rot);
    ctx.beginPath();
    a.verts.forEach((v, i) => {
      const an = (i / a.verts.length) * TAU;
      i ? ctx.lineTo(Math.cos(an) * a.r * v, Math.sin(an) * a.r * v)
        : ctx.moveTo(Math.cos(an) * a.r * v, Math.sin(an) * a.r * v);
    });
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#5c5348"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
  }
  // resource nodes
  for (const n of nodes) {
    if (n.taken) continue;
    const pulse = 0.6 + 0.4 * Math.sin(elapsed * 3 + n.pulse);
    ctx.fillStyle = RES[n.kind].color; ctx.globalAlpha = pulse;
    ctx.save(); ctx.translate(n.x, n.y); ctx.rotate(elapsed + n.pulse);
    ctx.fillRect(-7, -7, 14, 14); ctx.restore(); ctx.globalAlpha = 1;
    ctx.font = "11px sans-serif"; ctx.textAlign = "center";
    ctx.fillStyle = RES[n.kind].color;
    ctx.fillText(n.kind, n.x, n.y + 24);
  }
  // waypoint marker
  if (waypoint) {
    ctx.strokeStyle = "#ffd97a"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(waypoint.x, waypoint.y, 14, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(waypoint.x - 20, waypoint.y); ctx.lineTo(waypoint.x + 20, waypoint.y);
    ctx.moveTo(waypoint.x, waypoint.y - 20); ctx.lineTo(waypoint.x, waypoint.y + 20); ctx.stroke();
  }
  // particles
  for (const pt of particles) {
    ctx.globalAlpha = Math.max(0, pt.life);
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - 2, pt.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;
  // ship
  ctx.save(); ctx.translate(ship.x, ship.y); ctx.rotate(ship.angle);
  if (keys["w"] || keys["arrowup"] || waypoint) {
    ctx.fillStyle = "#ffb347";
    ctx.beginPath(); ctx.moveTo(-12, 7); ctx.lineTo(-26 - Math.random() * 10, 0); ctx.lineTo(-12, -7);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = "#eaf2ff";
  ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-12, -11); ctx.lineTo(-6, 0); ctx.lineTo(-12, 11);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#4da3ff"; ctx.beginPath(); ctx.arc(4, 0, 4, 0, TAU); ctx.fill();
  ctx.restore();
  // warp flash
  if (warpFlash > 0) {
    ctx.fillStyle = `rgba(190,230,255,${warpFlash * 0.7})`;
    ctx.fillRect(cam.x, cam.y, W, H);
  }
  ctx.restore();
  drawMinimap();
}

function drawMinimap() {
  mmx.clearRect(0, 0, 220, 140);
  mmx.fillStyle = "rgba(4,8,20,.9)"; mmx.fillRect(0, 0, 220, 140);
  const sc = 220 / 15200, ox = 10, oy = 10;
  const X = (x) => ox + (x + 1600) * sc, Y = (y) => oy + (y + 1900) * (140 / 3800);
  for (const s of SYSTEMS) { mmx.fillStyle = s.star; mmx.beginPath(); mmx.arc(X(s.cx), Y(s.cy), 3, 0, TAU); mmx.fill(); }
  for (const p of planets) {
    mmx.fillStyle = p.found ? "#9fe8c0" : "#ffd97a";
    mmx.beginPath(); mmx.arc(X(p.x), Y(p.y), p.found ? 2 : 2.6, 0, TAU); mmx.fill();
  }
  mmx.fillStyle = "#fff"; mmx.beginPath(); mmx.arc(X(ship.x), Y(ship.y), 3.4, 0, TAU); mmx.fill();
  mmx.strokeStyle = "#fff"; mmx.strokeRect(X(ship.x) - 5, Y(ship.y) - 5, 10, 10);
}

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  if (state === "playing") update(dt);
  else if (state === "title") elapsed += dt; // keep title screen alive (gate shimmer)
  draw();
  requestAnimationFrame(frame);
}

// Debug/test hook: exposes live state for automated playtesting only.
window.__drift = { ship, planets, SYSTEMS, get state() { return state; },
  get score() { return score; }, get found() { return found; },
  get fuel() { return ship.fuel; }, get hull() { return ship.hull; } };
requestAnimationFrame(frame);
