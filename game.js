/* MIDNIGHT ROUTE — a horror lane-racer.
   Built as a dependency-free canvas game with an optional built-in
   "autopilot" so the game can play itself, not just be played. */

(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const scoreEl = document.getElementById("score");
  const livesEl = document.getElementById("lives");
  const fuelFill = document.getElementById("fuel-fill");
  const aiToggle = document.getElementById("ai-toggle");
  const overlay = document.getElementById("overlay");
  const titleEl = document.getElementById("title");
  const subEl = document.getElementById("sub");
  const resultEl = document.getElementById("result");
  const startBtn = document.getElementById("start-btn");
  const staticFlash = document.getElementById("static-flash");
  const wrap = document.getElementById("wrap");

  const LANES = 3;
  const ROAD_MARGIN = 0.14; // fraction of width left/right of road

  let W = canvas.width, H = canvas.height;
  let laneWidth, roadLeft;

  function layout() {
    roadLeft = W * ROAD_MARGIN;
    laneWidth = (W - roadLeft * 2) / LANES;
  }
  layout();

  function laneCenter(i) { return roadLeft + laneWidth * (i + 0.5); }

  // ---------- audio (synthesized, no assets) ----------
  let actx;
  function burstNoise(duration, gainPeak) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const bufferSize = actx.sampleRate * duration;
      const buffer = actx.createBuffer(1, bufferSize, actx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      const src = actx.createBufferSource();
      src.buffer = buffer;
      const gain = actx.createGain();
      gain.gain.value = gainPeak;
      src.connect(gain).connect(actx.destination);
      src.start();
    } catch (e) { /* audio not available; fail silently */ }
  }
  function thud() {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const osc = actx.createOscillator();
      const gain = actx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(90, actx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(30, actx.currentTime + 0.3);
      gain.gain.setValueAtTime(0.5, actx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.35);
      osc.connect(gain).connect(actx.destination);
      osc.start(); osc.stop(actx.currentTime + 0.35);
    } catch (e) {}
  }

  // ---------- state ----------
  let state = "title"; // title | playing | over
  let aiDriving = false;
  let player, obstacles, distance, speed, lives, fuel, spawnTimer, spawnEvery;
  let scareTimer, scareUntil, flashUntil, invulnUntil, shakeUntil;
  let aiNextDecision = 0, aiTargetLane = 1;
  let keys = {};

  function reset() {
    player = { lane: 1, x: laneCenter(1), y: H - 110, w: laneWidth * 0.55, h: 70 };
    obstacles = [];
    distance = 0;
    speed = 220; // px/sec, world scroll speed
    lives = 3;
    fuel = 100;
    spawnTimer = 0;
    spawnEvery = 1.1;
    scareTimer = 2 + Math.random() * 3;
    scareUntil = 0;
    flashUntil = 0;
    invulnUntil = 0;
    shakeUntil = 0;
    aiNextDecision = 0;
    updateHud();
  }

  function updateHud() {
    scoreEl.textContent = Math.floor(distance);
    livesEl.textContent = "🚗 ".repeat(Math.max(lives, 0)).trim() || "—";
    fuelFill.style.width = Math.max(fuel, 0) + "%";
  }

  // ---------- obstacles ----------
  // type: 'wreck' (stationary-ish car), 'crawler' (zombie, drifts sideways), 'fuel' (pickup)
  function spawnObstacle() {
    const roll = Math.random();
    const type = roll < 0.12 ? "fuel" : roll < 0.62 ? "wreck" : "crawler";
    const lane = Math.floor(Math.random() * LANES);
    obstacles.push({
      type, lane,
      x: laneCenter(lane),
      y: -80,
      w: laneWidth * 0.55,
      h: type === "crawler" ? 60 : 68,
      drift: type === "crawler" ? (Math.random() < 0.5 ? -1 : 1) * 18 : 0,
      hit: false,
    });
  }

  // ---------- AI autopilot ----------
  // Looks at obstacles ahead in each lane within a window, scores each lane
  // by how far away the nearest hazard is, and picks the safest lane.
  // Re-decides on an interval (not every frame) so it "reacts" rather than
  // moving with perfect, instant precision.
  function aiDecide(now) {
    if (now < aiNextDecision) return;
    aiNextDecision = now + 0.35 + Math.random() * 0.15;
    const laneDanger = [Infinity, Infinity, Infinity];
    for (const o of obstacles) {
      if (o.type === "fuel") continue;
      if (o.y > player.y - 420 && o.y < player.y + 40) {
        const dist = player.y - o.y;
        if (dist < laneDanger[o.lane]) laneDanger[o.lane] = dist;
      }
    }
    let best = player.lane, bestScore = -Infinity;
    for (let L = 0; L < LANES; L++) {
      const laneChangePenalty = Math.abs(L - player.lane) * 25;
      const score = (laneDanger[L] === Infinity ? 9999 : laneDanger[L]) - laneChangePenalty;
      if (score > bestScore) { bestScore = score; best = L; }
    }
    aiTargetLane = best;
  }

  // ---------- update ----------
  let last = 0;
  function tick(ts) {
    const now = ts / 1000;
    const dt = Math.min(now - (last || now), 0.05);
    last = now;
    if (state === "playing") update(dt, now);
    render(now);
    requestAnimationFrame(tick);
  }

  function update(dt, now) {
    distance += speed * dt * 0.05;
    speed = Math.min(560, 220 + distance * 0.18);
    spawnEvery = Math.max(0.42, 1.1 - distance * 0.0012);

    fuel -= dt * 2.1;
    if (fuel <= 0) { fuel = 0; return gameOver("Ran out of gas. The dark catches up."); }

    // lane movement
    if (aiDriving) {
      aiDecide(now);
      if (player.lane < aiTargetLane) player.lane++;
      else if (player.lane > aiTargetLane) player.lane--;
    } else {
      if ((keys["ArrowLeft"] || keys["a"] || keys["A"]) && !keys._leftLatch) {
        player.lane = Math.max(0, player.lane - 1); keys._leftLatch = true;
      }
      if ((keys["ArrowRight"] || keys["d"] || keys["D"]) && !keys._rightLatch) {
        player.lane = Math.min(LANES - 1, player.lane + 1); keys._rightLatch = true;
      }
    }
    const targetX = laneCenter(player.lane);
    player.x += (targetX - player.x) * Math.min(1, dt * 10);

    // spawn
    spawnTimer += dt;
    if (spawnTimer >= spawnEvery) { spawnTimer = 0; spawnObstacle(); }

    // move obstacles, check collisions
    for (const o of obstacles) {
      o.y += speed * dt;
      if (o.drift) {
        o.x += o.drift * dt;
        const minX = roadLeft + o.w / 2, maxX = W - roadLeft - o.w / 2;
        if (o.x < minX || o.x > maxX) o.drift *= -1;
      }
      if (!o.hit && o.y > player.y - 50 && o.y < player.y + player.h &&
          Math.abs(o.x - player.x) < (o.w + player.w) / 2 * 0.82) {
        o.hit = true;
        if (o.type === "fuel") {
          fuel = Math.min(100, fuel + 28);
        } else if (now > invulnUntil) {
          lives--;
          invulnUntil = now + 1.4;
          shakeUntil = now + 0.3;
          flashUntil = now + 0.16;
          wrap.classList.add("shake");
          setTimeout(() => wrap.classList.remove("shake"), 290);
          thud();
          updateHud();
          if (lives <= 0) return gameOver("Something came through the windshield.");
        }
      }
    }
    obstacles = obstacles.filter(o => o.y < H + 100 && !(o.hit && o.type === "fuel"));

    // jump scare
    scareTimer -= dt;
    if (scareTimer <= 0 && now > scareUntil) {
      scareTimer = 5 + Math.random() * 7;
      scareUntil = now + 0.5;
      staticFlash.classList.remove("flash");
      void staticFlash.offsetWidth; // restart animation
      staticFlash.classList.add("flash");
      burstNoise(0.25, 0.35);
    }

    updateHud();
  }

  function gameOver(message) {
    state = "over";
    titleEl.textContent = "THE ROAD WINS";
    subEl.textContent = message;
    resultEl.textContent = `You made it ${Math.floor(distance)}m — driven by ${aiDriving ? "the autopilot" : "you"}.`;
    startBtn.textContent = "Try again";
    overlay.classList.remove("hidden");
  }

  // ---------- render ----------
  function drawRoad(now) {
    ctx.fillStyle = "#050506";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#121014";
    ctx.fillRect(roadLeft, 0, W - roadLeft * 2, H);
    // lane dashes, scrolling
    const dashLen = 34, gap = 26, cycle = dashLen + gap;
    const off = (now * (state === "playing" ? speed : 60)) % cycle;
    ctx.strokeStyle = "rgba(202,163,59,0.55)";
    ctx.lineWidth = 3;
    for (let L = 1; L < LANES; L++) {
      const x = roadLeft + laneWidth * L;
      for (let y = -cycle + off; y < H; y += cycle) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + dashLen); ctx.stroke();
      }
    }
    // shoulder fog
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, "rgba(60,74,58,0.25)");
    grad.addColorStop(0.5, "rgba(60,74,58,0.04)");
    grad.addColorStop(1, "rgba(60,74,58,0.22)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }

  function drawCar(x, y, w, h, bodyColor, lit) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = bodyColor;
    roundRect(-w / 2, -h / 2, w, h, 8);
    ctx.fill();
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    roundRect(-w / 2 + 5, -h / 2 + 10, w - 10, h * 0.3, 4); ctx.fill();
    if (lit) {
      ctx.fillStyle = "rgba(255,230,150,0.9)";
      ctx.beginPath(); ctx.arc(-w / 2 + 6, -h / 2 + 6, 4, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(w / 2 - 6, -h / 2 + 6, 4, 0, 7); ctx.fill();
    } else {
      ctx.fillStyle = "rgba(122,18,24,0.85)";
      ctx.beginPath(); ctx.arc(-w / 2 + 6, h / 2 - 6, 3.5, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(w / 2 - 6, h / 2 - 6, 3.5, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  function drawCrawler(x, y, w, h, now) {
    ctx.save();
    ctx.translate(x, y);
    const wob = Math.sin(now * 9 + x) * 4;
    ctx.fillStyle = "#2c2a28";
    roundRect(-w * 0.3, -h / 2, w * 0.6, h, 10); ctx.fill();
    ctx.fillStyle = "#c9b79a";
    ctx.beginPath(); ctx.ellipse(wob * 0.2, -h / 2 - 8, 13, 15, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#7a1218";
    ctx.beginPath(); ctx.arc(-5 + wob * 0.2, -h / 2 - 10, 2.2, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(5 + wob * 0.2, -h / 2 - 10, 2.2, 0, 7); ctx.fill();
    ctx.restore();
  }

  function drawFuelCan(x, y, w, h) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "#caa33b";
    roundRect(-w * 0.28, -h / 2, w * 0.56, h, 6); ctx.fill();
    ctx.fillStyle = "#0b0b0d";
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("+", 0, 5);
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function render(now) {
    drawRoad(now);
    for (const o of obstacles) {
      if (o.type === "wreck") drawCar(o.x, o.y, o.w, o.h, "#1d1b1f", false);
      else if (o.type === "crawler") drawCrawler(o.x, o.y, o.w, o.h, now);
      else drawFuelCan(o.x, o.y, o.w, o.h);
    }
    if (state !== "title") {
      const blinking = now < invulnUntil && Math.floor(now * 12) % 2 === 0;
      if (!blinking) drawCar(player.x, player.y, player.w, player.h, "#8a1a1a", true);
    }
  }

  // ---------- input ----------
  window.addEventListener("keydown", (e) => {
    if (["ArrowLeft", "ArrowRight", " ", "Enter"].includes(e.key)) e.preventDefault();
    keys[e.key] = true;
    if ((e.key === " " || e.key === "Enter") && state !== "playing") startGame();
  });
  window.addEventListener("keyup", (e) => {
    keys[e.key] = false;
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys._leftLatch = false;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys._rightLatch = false;
  });

  aiToggle.addEventListener("click", () => {
    aiDriving = !aiDriving;
    aiToggle.textContent = "Driver: " + (aiDriving ? "Autopilot" : "Human");
    aiToggle.setAttribute("aria-pressed", String(aiDriving));
  });

  startBtn.addEventListener("click", startGame);

  function startGame() {
    reset();
    state = "playing";
    titleEl.textContent = "MIDNIGHT ROUTE";
    subEl.textContent = "Something is pacing you down County Road 9.";
    resultEl.textContent = "";
    overlay.classList.add("hidden");
  }

  function fitCanvas() {
    const cssWidth = canvas.clientWidth;
    const scale = cssWidth / W;
    canvas.style.height = (H * scale) + "px";
  }
  window.addEventListener("resize", fitCanvas);
  fitCanvas();

  reset();
  requestAnimationFrame(tick);
})();
