// main.ts — Merapi Grand Prix entrypoint.
//
// Copies game/ and screenshots/ from this repository into the output
// directory and writes /output/dossier.json with buildDossier from the
// kit's vendor/makefun-game.ts (copied byte-identical, never edited).
//
//   node main.ts            (Node 22, stdlib only, no flags, no install)
//
// Output directory, in order:
//   1. $MAKEFUN_OUTPUT_DIR  (the grader sets this outside its sandbox)
//   2. /output              (the grader's default)
//   3. ./output             (local fallback, next to this repository)
//
// The repository root is resolved from import.meta.url, never from the
// working directory: the grader runs main.ts from a different cwd.

import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));

function pickOutputDir(): string {
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR;
  if (fromEnv && fromEnv.length > 0) return fromEnv;
  try {
    mkdirSync('/output', { recursive: true });
    return '/output';
  } catch {
    return join(REPO_ROOT, 'output');
  }
}

function main(): void {
  const outDir = pickOutputDir();
  mkdirSync(outDir, { recursive: true });
  cpSync(join(REPO_ROOT, 'game'), join(outDir, 'game'), { recursive: true });
  cpSync(join(REPO_ROOT, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
  const dossier = buildDossier(outDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  });
  const dossierPath = join(outDir, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  // Verify the round-trip: the file we just wrote must parse back as the
  // dossier schema. A corrupt or truncated write fails loudly here instead
  // of silently shipping a broken entry.
  const parsed = JSON.parse(readFileSync(dossierPath, 'utf8')) as { schema?: unknown };
  if (parsed.schema !== 'makefun/dossier/v1') {
    throw new Error(`dossier schema mismatch: ${String(parsed.schema)}`);
  }
  console.log(`merapi-grand-prix: wrote ${outDir} (dossier ${dossier.length} bytes, schema verified)`);
}

main();
