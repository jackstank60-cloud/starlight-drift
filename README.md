# Starlight Drift

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/jackstank60-cloud/starlight-drift/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/jackstank60-cloud/starlight-drift/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

> NOTE: the rank and reward badges above use the real GitHub owner and repository name.

An original, complete space exploration game that plays fully offline in a
desktop browser. Fly a small survey ship across three star systems, scan 12
planets (six of them wonder worlds with their own lore), collect Helium-3,
Titanium and Xenocrystals, dodge asteroids, dock at stations to refuel and
repair, and warp between systems until the survey is complete.

## Play it

```sh
# any static server, or just open the file:
python3 -m http.server 8000
# then open http://localhost:8000/game/
```

No build step, no dependencies, no network. Open `game/index.html` in Chrome
and press LAUNCH.

## Controls

- **W / ↑** thrust · **A D / ← →** turn · **S / Space** brake
- **Mouse click** set an autopilot course · **Click a planet** fly to it and auto-scan · **Right-click** clear course
- **E** scan the nearest planet in range · **P** pause · **H** help · **M** mute · **R** restart

## How it is built

- `game/index.html` + `game/style.css` + `game/game.js` — the whole game, canvas-drawn art, procedural WebAudio sounds, seeded world generation (same galaxy every run).
- `main.ts` — the make.fun entrypoint. Run with Node 22+: it copies game/ and screenshots/ to `$MAKEFUN_OUTPUT_DIR` (or `./out` locally) and writes `dossier.json` there with the kit's vendored library (`vendor/makefun-game.ts`, copied from the official kit unchanged — the scorer requires the dossier to equal what that library writes).
- `screenshots/` — 3–4 real renders of the game running.

## Verify the entrypoint locally

```sh
node main.ts            # writes out/dossier.json and out/manifest.json
node main.ts && node main.ts   # deterministic: identical output both times
```

---

Entered on [make.fun](https://make.fun/?ref={referral_code}&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards
