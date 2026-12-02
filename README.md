# best-racing-game-20261202-2000

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/rfky18/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/rfky18/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

**Merapi Grand Prix:** a top-down 2D racing game on a closed circuit inspired by Mount Merapi — 3 laps, 4 cars (you + 3 AI rivals RAKA, SARI, BIMO), 3 cars to choose from (KOMODO balanced / ELANG top speed / BANTENG handling). Corners reward braking early; drifting is visible (lean, tyre marks, smoke, DRIFT! indicator) but scrubs speed. Start lights 3-2-1-GO, lap counter, speed readout, race position, timer, best lap, minimap, finish results with standings, off-track slowdown, wall sparks, synthesized WebAudio engine and skid sounds.

**Controls:** arrows/WASD drive · Enter start · P pause · R restart · M mute · ESC menu.

**Layout:** `game/index.html` + `game/src/` — one file per job (`track`, `physics`, `ai`, `race`, `render`, `hud`, `input`, `audio`, `storage`, `main`); `main.ts` hands the entry in via the vendored `vendor/makefun-game.ts`.

**Screenshots:** `screenshots/` holds 4 real renders of the game's own code (cover, start lights, drift, finish).

## Run it

```sh
node main.ts
```

Then open `output/game/index.html` in a browser — or serve `game/` directly. No build step, no network requests — every asset is drawn on canvas and every sound is synthesized with WebAudio.

---

<sub>Entered on [make.fun](https://make.fun/?ref=2pd6m625&utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
