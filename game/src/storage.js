// storage.js — best lap / best race times in localStorage, guarded so a
// blocked or full store never throws into the game loop.
const KEY = 'merapi-grand-prix-best-v1';

export function loadBest() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { bestLap: null, bestRace: null };
    const v = JSON.parse(raw);
    return {
      bestLap: typeof v.bestLap === 'number' ? v.bestLap : null,
      bestRace: typeof v.bestRace === 'number' ? v.bestRace : null,
    };
  } catch {
    return { bestLap: null, bestRace: null };
  }
}

export function saveBest(patch) {
  try {
    const cur = loadBest();
    const next = { ...cur, ...patch };
    localStorage.setItem(KEY, JSON.stringify(next));
    return next;
  } catch {
    return loadBest();
  }
}

/** "1:23.456" — the one time format used everywhere (HUD, results, menu). */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
