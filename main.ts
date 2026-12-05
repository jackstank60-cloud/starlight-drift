// Starlight Drift — make.fun entrypoint (Node 22, no network).
// The grader runs `node /bot/main.ts` in a sandbox with a read-only repo at
// /bot and an empty writable output dir at $MAKEFUN_OUTPUT_DIR (/output).
// This program copies game/ and screenshots/ to the output dir and writes
// /output/dossier.json with the kit's vendored library, exactly as the
// scorer requires: the dossier must equal what buildDossier writes from
// game/ and screenshots/. It reads nothing outside its own repository,
// uses no environment secrets, no eval, no dynamic import, and no
// wall-clock time, so two runs agree.
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError, type DossierCaps } from "./vendor/makefun-game.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)));
const OUT = process.env.MAKEFUN_OUTPUT_DIR || join(ROOT, "out");

mkdirSync(OUT, { recursive: true });
cpSync(join(ROOT, "game"), join(OUT, "game"), { recursive: true });
if (existsSync(join(ROOT, "screenshots"))) {
  cpSync(join(ROOT, "screenshots"), join(OUT, "screenshots"), { recursive: true });
}

// The scorer's own caps (competition.yaml / gate.json): only
// text_max_bytes shapes the bytes; the others refuse an entry the scorer
// would refuse (more than 4 screenshots or one over 256 KiB; more than
// 993 files in game/ or 48 MiB of game files in all, or a path under
// game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(OUT, "dossier.json"), buildDossier(OUT, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error("dossier refused: " + err.message);
  process.exit(1);
}
console.log("Starlight Drift verified: dossier written to " + join(OUT, "dossier.json"));
