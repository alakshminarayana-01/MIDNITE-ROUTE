# Midnight Route

A small horror-themed lane racer that runs in the browser — no build step,
no dependencies, no external assets. It also ships with a built-in
**autopilot** that can play the game by itself, so you can watch the AI
drive or take the wheel yourself.

## Run it

Just open `index.html` in a browser. That's it — everything (HTML, CSS,
canvas rendering, synthesized sound effects) is in this folder.

To serve it locally instead of opening the file directly (useful if you
want to test from a phone on the same network):

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Controls

- **← / →** or **A / D** — change lanes
- **Space / Enter** — start or restart after a crash
- **"Driver" button** — toggle between Human and Autopilot

## How the autopilot works

Every ~0.3–0.5 seconds it looks ahead in each of the three lanes for the
nearest hazard, scores each lane by how far away that hazard is (with a
small penalty for lane-changing so it doesn't swerve pointlessly), and
steers toward the safest lane. It reacts on an interval rather than
instantly, so it drives more like a cautious human than a perfect
calculator — and it can still be caught out by a crawler that drifts into
its lane after it has already committed.

## What's in the game

- Three-lane scrolling road that speeds up the longer you survive
- Wrecked cars and "crawlers" (they drift sideways) to dodge
- A fuel gauge that drains over time — fuel canisters refill it, running
  out ends the run
- Three lives, with a brief invulnerability window and screen-shake after
  a hit
- Random jump scares (a screen-static flash + a synthesized thud) on an
  unpredictable timer, just to keep you from settling in

## Files

```
index.html   structure + HUD
style.css    visual design (palette, layout, effects)
game.js      game loop, rendering, input, autopilot
```

## Publishing this as a GitHub repo

```bash
git init
git add .
git commit -m "Midnight Route: horror lane racer"
git branch -M main
git remote add origin <your-repo-url>
git push -u origin main
```

Enable GitHub Pages on the repo (Settings → Pages → deploy from `main`)
and the game will be playable at `https://<you>.github.io/<repo>/`.

## Ideas for extending it

- Add a second track theme (fog forest, abandoned highway) that swaps in
  at distance milestones
- Let the autopilot's reaction delay scale with "panic" so it visibly
  gets worse under pressure
- Track a local high-score with `localStorage`
