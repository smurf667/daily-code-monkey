(() => {
  'use strict';

  // ---------- configuration ----------
  const STEP = 30;              // seconds per +/- click
  const MIN_LIMIT = 30;
  const MAX_LIMIT = 3600;
  const DEFAULT_LIMIT = 150;    // 2:30
  const COOKED_TEXT_FONT_SIZE = 44;
  const RUNNING_MESSAGE_INTERVAL = 20_000;
  const RUNNING_MESSAGE_FADE_MS = 250;

  // Phase boundaries as a fraction of the time limit.
  const PUZZLED_AT = 0.6;       // banana is gone, head scratching starts
  const SWEAT_AT = 0.85;        // sweat drops, faster scratching, darting eyes
  const BANANA_EATEN_AT = 0.58; // the last bite happens just before the puzzled phase

  const MESSAGES = {
    calm: [
      'Compiling…', 'Chewing on it', 'In the flow', 'Pair-chewing', 'Refactoring',
      'Smooth build', 'Keeping it crisp', 'Locked in', 'Steady commits', 'Easy does it',
      'Tests are green', 'Banana-driven development',
    ],
    puzzled: [
      'Hmm, a bug?', 'Reading the stack trace', 'Scratching the surface', 'Where did that go?',
      'Works on my machine…', 'Let me think', 'Rubber-duck time', 'Is it the cache?',
    ],
    sweat: [
      'Deploying on Friday…', 'Merge conflict!', 'Is that a segfault?', 'Hotfix incoming',
      'Build is red!', 'Wrap it up!', 'Production is on fire', 'Time to ship!',
    ],
  };
  const SUCCESS_MESSAGES = [
    'Shipped!', 'Merged!', 'LGTM!', 'Nailed it!', 'All green!', 'Released it!',
    'Short and sweet!', 'Right on time!', 'Crushed it!', 'Mic drop!',
  ];
  const FAILURE_MESSAGES = [
    'Gone bananas!', 'Segfault!', 'Monkey business!', 'Stack overflow!', "Nullpointer!",
    'Out of memory!', 'Build failed!', 'Core dumped!', 'Ooh ooh, ahh ahh!',
  ];

  // Sounds are optional: drop the files next to index.html and they are picked up.
  // Missing files are silently ignored. "loop" sounds fade in and out with the phase.
  const SOUND_FILES = {
    chew:    { src: 'chew.mp3',    loop: true, volume: 0.2 }, // calm phase, while running
    scratch: { src: 'scratch.mp3', loop: true, volume: 0.8 }, // puzzled + sweating, while running (faster when sweating)
    blink:   { src: 'blink.mp3' },                            // on every blink
    hmm:     { src: 'hmm.mp3' },                              // when the puzzled phase starts
    fall:    { src: 'fall.mp3' },                             // when the chimp topples
  };

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // chimp geometry (local coordinates: origin = middle of the stool seat)
  const SHOULDER_L = [-44, -80];
  const SHOULDER_R = [44, -80];
  const UPPER = 46, FORE = 44;
  const HEAD_Y = -146;
  const MOUTH_Y = HEAD_Y + 25;
  const REST_L = [-44, -16];
  const REST_R = [44, -16];
  const EAT_HAND = [-46, -104];
  const SCRATCH_HAND = [60, -160];
  const BANANA_LEN = 46;
  const FLOOR_Y = 86;           // where the dropped peel lands
  const FALL_CENTER = [0, -61]; // the chimp rotates around the middle of its body
  const FALL_ANGLE = -90;       // degrees, negative = backwards (to the left)
  const FALL_SHIFT = [-25, 103];

  const FUR_SKIN = { skin: [232, 191, 154], muzzle: [244, 217, 188] };
  const FLUSHED  = { skin: [243, 140, 118], muzzle: [248, 178, 158] };

  // ---------- elements ----------
  const $ = (id) => document.getElementById(id);
  const scene = $('scene');
  const chimpEl = $('chimp');
  const headEl = $('head');
  const stoolEl = $('stool');
  const shadowEl = $('shadow');
  const mouthEl = $('mouth');
  const browL = $('browL');
  const browR = $('browR');
  const lids = [...scene.querySelectorAll('.lid')];
  const pupilBoxes = [...scene.querySelectorAll('.pupilbox')];
  const drops = [...$('drops').children];
  const armL = [$('armLo'), $('armLf')];
  const armR = [$('armRo'), $('armRf')];
  const handL = $('handL');
  const handR = $('handR');
  const bananaEl = $('banana');
  const fruitEl = $('fruit');
  const bitePath = $('bitePath');
  const arcsEl = $('arcs');
  const arcPaths = [...arcsEl.children];
  const qmark = $('qmark');
  const peelDropEl = $('peelDrop');
  const starsEl = $('stars');
  const starUses = [...starsEl.children];
  const cookedText = $('cookedText');
  const timerEl = $('timer');
  const statusEl = $('status');
  const roundLabel = $('roundLabel');
  const limitValue = $('limitValue');
  const limitDown = $('limitDown');
  const limitUp = $('limitUp');
  const soundToggle = $('soundToggle');
  const startStop = $('startStop');
  const nextBtn = $('next');
  const finishBtn = $('finish');
  const summaryEl = $('summary');

  // a five-pointed star for the dizzy stars
  (function buildStar() {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 9 : 4;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      pts.push((Math.cos(a) * r).toFixed(2) + ' ' + (Math.sin(a) * r).toFixed(2));
    }
    $('starShape').setAttribute('d', 'M' + pts.join(' L') + ' Z');
  })();

  // ---------- sound (optional files) ----------
  const sounds = {};
  for (const [name, cfg] of Object.entries(SOUND_FILES)) {
    const audio = new Audio();
    audio.preload = 'auto';
    audio.loop = !!cfg.loop;
    const s = { audio, ok: true, level: 0, pending: false, max: cfg.volume ?? 1 };
    audio.addEventListener('error', () => { s.ok = false; });
    audio.src = cfg.src;
    sounds[name] = s;
  }
  let soundEnabled = false;
  let audioUnlocked = false;

  function playOnce(name) {
    const s = sounds[name];
    if (!soundEnabled || !audioUnlocked || !s || !s.ok) return;
    try {
      s.audio.currentTime = 0;
      s.audio.volume = s.max;
      const playback = s.audio.play();
      if (playback) playback.catch(() => { /* missing file or blocked autoplay */ });
    } catch (e) { /* ignore */ }
  }

  // Fades a looping sound towards its wanted state; call every frame.
  function driveLoop(name, want, dt, rate) {
    const s = sounds[name];
    if (!s || !s.ok) return;
    const target = want && soundEnabled && audioUnlocked ? 1 : 0;
    s.level += (target - s.level) * (1 - Math.exp(-dt * 6));
    if (s.level < 0.02 && target === 0) {
      s.level = 0;
      if (!s.audio.paused) s.audio.pause();
      return;
    }
    s.audio.volume = Math.min(1, Math.max(0, s.level * s.max));
    if (rate) s.audio.playbackRate = rate;
    if (s.audio.paused && !s.pending) {
      s.pending = true;
      const playback = s.audio.play();
      if (playback) {
        playback.catch(() => { /* missing file or blocked autoplay */ }).finally(() => { s.pending = false; });
      } else {
        s.pending = false;
      }
    }
  }
  function silenceAll() {
    Object.values(sounds).forEach((s) => { s.level = 0; s.audio.pause(); });
  }

  // ---------- 1-D Perlin (gradient) noise ----------
  function makeNoise(seed) {
    let s = seed >>> 0;
    const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    const g = Array.from({ length: 256 }, () => rnd() * 2 - 1);
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    return (x) => {
      const i = Math.floor(x), f = x - i;
      const a = g[i & 255] * f;
      const b = g[(i + 1) & 255] * (f - 1);
      return 2 * (a + (b - a) * fade(f)); // roughly -1..1
    };
  }
  const noise = makeNoise(20261201);

  // ---------- state ----------
  let limit = DEFAULT_LIMIT;
  try {
    const saved = parseInt(localStorage.getItem('dailycodemonkey.limit'), 10);
    if (saved >= MIN_LIMIT && saved <= MAX_LIMIT && saved % STEP === 0) limit = saved;
  } catch (e) { /* storage unavailable */ }

  let elapsedMs = 0;
  let running = false;
  let sessionStarted = false;
  let runningMessage = '';
  let nextRunningMessageAt = 0;
  let runningMessageTimeout = null;
  let messagePhase = 'calm';
  let successMessage = '';
  let startedAt = 0;
  const rounds = [];

  const choose = (options) => options[Math.floor(Math.random() * options.length)];
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const fmt = (sec) => {
    sec = Math.max(0, Math.floor(sec));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  };
  const isCooked = () => elapsedMs > 0 && elapsedMs >= limit * 1000;
  const progress = () => (elapsedMs <= 0 ? 0 : elapsedMs / (limit * 1000));
  const phaseOf = (p, cooked) => (cooked ? 'cooked' : p >= SWEAT_AT ? 'sweat' : p >= PUZZLED_AT ? 'puzzled' : 'calm');

  function fitCookedText() {
    const rect = scene.getBoundingClientRect();
    const viewBox = scene.viewBox.baseVal;
    const scale = Math.min(rect.width / viewBox.width, rect.height / viewBox.height);
    if (!scale) return;

    cookedText.style.fontSize = COOKED_TEXT_FONT_SIZE + 'px';
    const textWidth = cookedText.getComputedTextLength();
    const availableWidth = rect.width / scale - 16 - 7;
    if (textWidth > availableWidth) {
      cookedText.style.fontSize = COOKED_TEXT_FONT_SIZE * Math.max(0, availableWidth) / textWidth + 'px';
    }
  }
  new ResizeObserver(fitCookedText).observe(scene);
  document.fonts.ready.then(fitCookedText);

  // ---------- controls ----------
  function clearRunningMessageFade() {
    if (runningMessageTimeout !== null) {
      clearTimeout(runningMessageTimeout);
      runningMessageTimeout = null;
    }
    statusEl.classList.remove('fading');
  }

  function messagePool() {
    return MESSAGES[phaseOf(progress(), false)];
  }

  function rotateRunningMessage() {
    statusEl.classList.add('fading');
    runningMessageTimeout = setTimeout(() => {
      runningMessage = choose(messagePool().filter((message) => message !== runningMessage));
      statusEl.classList.remove('fading');
      runningMessageTimeout = null;
    }, RUNNING_MESSAGE_FADE_MS);
  }

  function updateRunningMessage() {
    if (!running || isCooked()) return;
    const phase = phaseOf(progress(), false);
    if (phase !== messagePhase) { // a new phase gets a fitting message right away
      messagePhase = phase;
      nextRunningMessageAt = elapsedMs;
    }
    if (elapsedMs < nextRunningMessageAt) return;
    nextRunningMessageAt = elapsedMs + RUNNING_MESSAGE_INTERVAL;
    rotateRunningMessage();
  }

  function start() {
    if (running) return;
    audioUnlocked = true;
    sessionStarted = true;
    running = true;
    clearRunningMessageFade();
    messagePhase = phaseOf(progress(), false);
    runningMessage = choose(messagePool());
    nextRunningMessageAt = elapsedMs + RUNNING_MESSAGE_INTERVAL;
    startedAt = performance.now() - elapsedMs;
  }
  function stop() {
    if (!running) return;
    elapsedMs = Math.max(0, performance.now() - startedAt);
    running = false;
    if (elapsedMs > 0) successMessage = choose(SUCCESS_MESSAGES);
    clearRunningMessageFade();
  }
  function resetRound() {
    running = false;
    elapsedMs = 0;
  }
  function recordRound() {
    if (elapsedMs <= 0) return;
    rounds.push({ elapsed: elapsedMs, limit: limit * 1000, alive: elapsedMs < limit * 1000 });
  }
  function setLimit(v) {
    limit = Math.min(MAX_LIMIT, Math.max(MIN_LIMIT, v));
    try { localStorage.setItem('dailycodemonkey.limit', String(limit)); } catch (e) { /* ignore */ }
  }

  startStop.addEventListener('click', () => (running ? stop() : start()));
  nextBtn.addEventListener('click', () => {
    stop();
    recordRound();
    resetRound();
    start();
  });
  finishBtn.addEventListener('click', () => {
    stop();
    recordRound();
    resetRound();
    showSummary();
  });
  limitDown.addEventListener('click', () => { if (!sessionStarted) setLimit(limit - STEP); });
  limitUp.addEventListener('click', () => { if (!sessionStarted) setLimit(limit + STEP); });
  soundToggle.addEventListener('click', () => {
    audioUnlocked = true;
    soundEnabled = !soundEnabled;
    soundToggle.textContent = soundEnabled ? '\u{1F508}' : '\u{1F507}';
    soundToggle.setAttribute('aria-label', soundEnabled ? 'Disable sound' : 'Enable sound');
    soundToggle.setAttribute('aria-pressed', String(soundEnabled));
    if (!soundEnabled) silenceAll();
  });
  $('newSession').addEventListener('click', () => {
    rounds.length = 0;
    resetRound();
    sessionStarted = false;
    summaryEl.hidden = true;
  });

  function showSummary() {
    const alive = rounds.filter((r) => r.alive).length;
    $('aliveCount').textContent = alive;
    $('cookedCount').textContent = rounds.length - alive;
    $('summaryEmpty').hidden = rounds.length > 0;
    const list = $('roundList');
    list.textContent = '';
    rounds.forEach((r, i) => {
      const li = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = 'Round ' + (i + 1);
      const time = document.createElement('span');
      time.textContent = fmt(r.elapsed / 1000) + ' / ' + fmt(r.limit / 1000);
      const res = document.createElement('span');
      res.className = r.alive ? 'ok' : 'bad';
      res.textContent = r.alive ? 'Shipped' : 'Crashed';
      li.append(name, time, res);
      list.appendChild(li);
    });
    summaryEl.hidden = false;
    silenceAll();
  }

  // ---------- UI sync (only touches the DOM on change) ----------
  const cache = {};
  const setText = (key, el, text) => { if (cache[key] !== text) { cache[key] = text; el.textContent = text; } };
  const setDisabled = (key, el, v) => { if (cache[key] !== v) { cache[key] = v; el.disabled = v; } };

  function updateUI(cooked, phase) {
    setText('timer', timerEl, fmt(elapsedMs / 1000));
    timerEl.classList.toggle('over', cooked);
    timerEl.classList.toggle('warn', phase === 'sweat');
    if (document.body.dataset.phase !== phase) document.body.dataset.phase = phase;
    setText('limit', limitValue, fmt(limit));
    setText('round', roundLabel, 'Round ' + (rounds.length + 1));

    let status;
    if (cooked) status = 'Overtime';
    else if (running) status = runningMessage;
    else if (elapsedMs > 0) status = successMessage;
    else status = 'Ready when you are';
    setText('status', statusEl, status);

    setText('startStop', startStop, running ? 'Stop' : (elapsedMs > 0 ? 'Resume' : 'Start'));
    startStop.classList.toggle('running', running);
    const locked = sessionStarted;
    setDisabled('ld', limitDown, locked || limit <= MIN_LIMIT);
    setDisabled('lu', limitUp, locked || limit >= MAX_LIMIT);
    setDisabled('next', nextBtn, elapsedMs <= 0);
  }

  // ---------- chimp animation ----------

  // Two-link arm: returns the elbow and (reachable) hand position.
  // sign +1 = left arm (elbow bends outwards to the left), -1 = right arm.
  function solveArm(sx, sy, tx, ty, sign) {
    let dx = tx - sx, dy = ty - sy;
    const d = Math.hypot(dx, dy) || 0.001;
    const dc = clamp(d, Math.abs(UPPER - FORE) + 2, UPPER + FORE - 0.5);
    dx *= dc / d; dy *= dc / d;
    const phi = Math.atan2(-dx, dy);
    const cosA = (UPPER * UPPER + dc * dc - FORE * FORE) / (2 * UPPER * dc);
    const alpha = Math.acos(clamp(cosA, -1, 1));
    const ts = phi + sign * alpha;
    return { ex: sx - Math.sin(ts) * UPPER, ey: sy + Math.cos(ts) * UPPER, hx: sx + dx, hy: sy + dy };
  }
  function drawArm(paths, hand, sx, sy, arm) {
    const d = 'M' + sx + ' ' + sy + ' L' + arm.ex.toFixed(1) + ' ' + arm.ey.toFixed(1) + ' L' + arm.hx.toFixed(1) + ' ' + arm.hy.toFixed(1);
    paths[0].setAttribute('d', d);
    paths[1].setAttribute('d', d);
    hand.setAttribute('cx', arm.hx.toFixed(1));
    hand.setAttribute('cy', arm.hy.toFixed(1));
  }

  const mixRgb = (a, b, t) => 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')';

  // smoothed weights
  let eatW = 1;      // banana pose
  let scratchW = 0;  // head scratching
  let sweatW = 0;    // sweating / panic
  let cookW = 0;     // "cooked" face
  let runW = 0;      // timer running
  let dizzyW = 0;
  let chewPh = 0, scratchPh = 0;
  let flushT = 0, lastFlush = -1;
  let fallF = 0;     // 0 upright .. 1 lying down
  let cookedAt = null;
  let lastPhase = 'calm';
  let blinkAt = 1.5, blinkStart = -1, lastLid = -1;
  const BLINK_DUR = 0.18;
  let dartAt = 0, dartX = 0, dartY = 0, pupX = 0, pupY = 0;
  const mouth = { w: 12, tl: 5, tr: 5, bl: 6, br: 6 };
  const brows = { li: -16, lo: -17, ri: -16, ro: -17 };
  const peel = { on: false, rest: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0 };

  // stand-in position of a chimp-local point in the world (used for the dizzy stars)
  function chimpToWorld(x, y, a, tx, ty) {
    const r = a * Math.PI / 180;
    const rx = x - FALL_CENTER[0], ry = y - FALL_CENTER[1];
    return [
      rx * Math.cos(r) - ry * Math.sin(r) + FALL_CENTER[0] + tx,
      rx * Math.sin(r) + ry * Math.cos(r) + FALL_CENTER[1] + ty,
    ];
  }

  function fallFraction(time, dt, cooked) {
    if (cooked) {
      if (cookedAt === null) cookedAt = time;
      const t = time - cookedAt;
      const T = reduceMotion ? 0.25 : 0.55;
      if (t < T) {
        fallF = (t / T) * (t / T);                       // accelerating fall
      } else {
        const tb = t - T;
        fallF = 1 - (reduceMotion ? 0 : 0.09) * Math.exp(-5 * tb) * Math.abs(Math.sin(10 * tb)); // little bounce
      }
      return t;
    }
    cookedAt = null;
    fallF += (0 - fallF) * (1 - Math.exp(-dt * 7));       // gets back on the stool
    if (fallF < 0.001) fallF = 0;
    return -1;
  }

  function animateChimp(time, dt, cooked, phase) {
    const motion = reduceMotion ? 0.35 : 1;
    const p = progress();
    const k = (rate) => 1 - Math.exp(-dt * rate);

    // --- weights ---
    eatW += ((!cooked && p < PUZZLED_AT ? 1 : 0) - eatW) * k(4);
    scratchW += ((!cooked && p >= PUZZLED_AT ? 1 : 0) - scratchW) * k(5);
    sweatW += ((!cooked && p >= SWEAT_AT ? 1 : 0) - sweatW) * k(3.5);
    cookW += ((cooked ? 1 : 0) - cookW) * k(14);
    runW += ((running ? 1 : 0) - runW) * k(4);

    // --- phase transitions (sounds, banana reset) ---
    if (phase !== lastPhase) {
      if (phase === 'puzzled' && lastPhase === 'calm' && running) playOnce('hmm');
      lastPhase = phase;
    }
    const fallT = fallFraction(time, dt, cooked);
    if (cooked && fallT >= 0 && fallT - dt < 0) {
      playOnce('fall');
      scene.classList.add('cooked');
      cookedText.textContent = choose(FAILURE_MESSAGES);
      fitCookedText();
    } else if (!cooked && scene.classList.contains('cooked')) {
      scene.classList.remove('cooked');
    }

    // --- chewing / scratching clocks ---
    const chewActive = eatW * runW * (1 - cookW);
    chewPh += dt * 2.4 * Math.PI * 2 * chewActive;
    const chewOpen = chewActive * (0.5 - 0.5 * Math.cos(chewPh));
    const scratchFreq = 2.6 + 2.8 * smooth(SWEAT_AT, SWEAT_AT + 0.05, p);
    scratchPh += dt * scratchFreq * Math.PI * 2 * (0.35 + 0.65 * runW);
    const scratchRun = scratchW * (0.3 + 0.7 * runW) * (1 - cookW);

    // --- body sway ---
    const sway = 0.5 + 0.5 * runW;
    const nx = noise(time * 0.45) * 3 * sway * motion;
    const nr = noise(time * 0.4 + 100) * 1.6 * sway * motion;
    const shake = sweatW * (1 - cookW) * Math.sin(time * 38) * 0.8 * motion; // nervous tremble

    // --- topple ---
    const a = FALL_ANGLE * fallF;
    let antic = 0;                         // small lean forward before the fall
    if (cooked && fallT >= 0 && fallT < 0.25 && !reduceMotion) antic = 6 * Math.sin(Math.PI * fallT / 0.25);
    const tx = FALL_SHIFT[0] * fallF;
    const ty = FALL_SHIFT[1] * fallF;
    chimpEl.setAttribute('transform',
      'translate(' + (tx + nx * (1 - fallF) + shake).toFixed(2) + ' ' + ty.toFixed(2) + ') rotate(' +
      (a + antic + nr * (1 - fallF)).toFixed(2) + ' ' + FALL_CENTER[0] + ' ' + FALL_CENTER[1] + ')');

    const stoolTip = 72 * smooth(0.12, 0.8, fallF);
    stoolEl.setAttribute('transform', 'rotate(' + stoolTip.toFixed(2) + ' 66 90)');
    shadowEl.setAttribute('rx', (118 + 28 * fallF).toFixed(1));
    shadowEl.setAttribute('cx', (-14 * fallF).toFixed(1));

    // --- head ---
    const bob = 1.6 * chewOpen + noise(time * 0.7 + 7) * 0.8 * motion;
    const tilt = scratchW * 5 * (1 - cookW) + Math.sin(time * 1.3) * 1.2 * motion - cookW * 6;
    headEl.setAttribute('transform', 'translate(0 ' + (HEAD_Y + bob).toFixed(2) + ') rotate(' + tilt.toFixed(2) + ' 0 44)');

    // --- arms ---
    const eatBob = -3 * chewOpen;
    const lTarget = [
      lerp(REST_L[0], EAT_HAND[0], eatW) + shake,
      lerp(REST_L[1], EAT_HAND[1], eatW) + eatBob + sweatW * Math.sin(time * 30) * 0.8 * motion,
    ];
    const sx = 8 * Math.sin(scratchPh) * scratchRun;
    const sy = 3 * Math.sin(scratchPh * 2 + 1) * scratchRun;
    const rTarget = [
      lerp(REST_R[0], SCRATCH_HAND[0], scratchW) + sx,
      lerp(REST_R[1], SCRATCH_HAND[1], scratchW) + sy,
    ];
    const lArm = solveArm(SHOULDER_L[0], SHOULDER_L[1], lTarget[0], lTarget[1], +1);
    const rArm = solveArm(SHOULDER_R[0], SHOULDER_R[1], rTarget[0], rTarget[1], -1);
    drawArm(armL, handL, SHOULDER_L[0], SHOULDER_L[1], lArm);
    drawArm(armR, handR, SHOULDER_R[0], SHOULDER_R[1], rArm);

    // --- banana ---
    const rem = p >= PUZZLED_AT ? 0 : clamp(1 - p / BANANA_EATEN_AT);
    const holding = !cooked && p < PUZZLED_AT;
    bananaEl.style.display = holding && eatW > 0.05 ? '' : 'none';
    if (holding) {
      const mx = 0, my = MOUTH_Y + bob;
      const ang = Math.atan2(mx - lArm.hx, -(my - lArm.hy)) * 180 / Math.PI;
      bananaEl.setAttribute('transform', 'translate(' + lArm.hx.toFixed(1) + ' ' + lArm.hy.toFixed(1) + ') rotate(' + ang.toFixed(1) + ')');
      const h = BANANA_LEN * rem;
      fruitEl.style.display = h > 1 ? '' : 'none';
      bitePath.setAttribute('d',
        'M-16 2 L-16 ' + (-h + 3).toFixed(1) + ' L-9 ' + (-h - 2).toFixed(1) + ' L-3 ' + (-h + 4).toFixed(1) +
        ' L3 ' + (-h - 2).toFixed(1) + ' L9 ' + (-h + 3).toFixed(1) + ' L16 ' + (-h).toFixed(1) + ' L16 2 Z');
    }

    // the empty peel drops to the floor when the puzzled phase starts
    if (!cooked && p < PUZZLED_AT) {
      peel.on = false;
      peelDropEl.setAttribute('visibility', 'hidden');
    } else if (!peel.on && p >= PUZZLED_AT && !cooked) {
      peel.on = true; peel.rest = false;
      peel.x = lArm.hx; peel.y = lArm.hy;
      peel.vx = -45 - Math.random() * 30; peel.vy = -130; peel.rot = 63; peel.vr = -200;
    }
    if (peel.on && !peel.rest) {
      peel.vy += 1100 * dt;
      peel.x += peel.vx * dt; peel.y += peel.vy * dt; peel.rot += peel.vr * dt;
      if (peel.y >= FLOOR_Y) {
        peel.y = FLOOR_Y;
        if (Math.abs(peel.vy) > 150) { peel.vy *= -0.35; peel.vx *= 0.6; peel.vr *= 0.5; }
        else { peel.rest = true; peel.vr = 0; peel.rot = 8; }
      }
    }
    if (peel.on) {
      peelDropEl.setAttribute('visibility', 'visible');
      peelDropEl.setAttribute('transform', 'translate(' + peel.x.toFixed(1) + ' ' + peel.y.toFixed(1) + ') rotate(' + peel.rot.toFixed(1) + ')');
    }

    // --- face: mouth ---
    const wavy = Math.sin(time * 5) * 1.2;
    let tw, ttl, ttr, tbl, tbr;
    const calm = { w: 12, tl: 4.5, tr: 4.5, bl: 5.5, br: 5.5 };
    const puz = { w: 11, tl: -3.5, tr: 6, bl: -2.5, br: 7 };
    const wor = { w: 9, tl: -4 + wavy, tr: -4 - wavy, bl: -3, br: -3 };
    const oh = { w: 7.5, tl: -7, tr: -7, bl: 15, br: 15 };
    const mix = (key) => {
      let v = calm[key];
      v = lerp(v, puz[key], scratchW);
      v = lerp(v, wor[key], sweatW);
      v = lerp(v, oh[key], cookW);
      return v;
    };
    tw = mix('w'); ttl = mix('tl'); ttr = mix('tr'); tbl = mix('bl'); tbr = mix('br');
    // chewing opens the lower lip
    tbl += chewOpen * 11; tbr += chewOpen * 11;
    ttl -= chewOpen * 1.5; ttr -= chewOpen * 1.5;
    const mk = k(cooked ? 18 : 12);
    mouth.w += (tw - mouth.w) * mk; mouth.tl += (ttl - mouth.tl) * mk; mouth.tr += (ttr - mouth.tr) * mk;
    mouth.bl += (tbl - mouth.bl) * mk; mouth.br += (tbr - mouth.br) * mk;
    const w = mouth.w;
    mouthEl.setAttribute('d',
      'M' + (-w).toFixed(1) + ' 0 C' + (-w / 3).toFixed(1) + ' ' + mouth.tl.toFixed(1) + ' ' + (w / 3).toFixed(1) + ' ' + mouth.tr.toFixed(1) + ' ' + w.toFixed(1) +
      ' 0 C' + (w / 3).toFixed(1) + ' ' + mouth.br.toFixed(1) + ' ' + (-w / 3).toFixed(1) + ' ' + mouth.bl.toFixed(1) + ' ' + (-w).toFixed(1) + ' 0 Z');

    // --- face: brows ---
    const bw = Math.sin(time * 3) * 1.5 * scratchW * (1 - sweatW);
    const tb = {
      li: lerp(lerp(-16, -25, scratchW) + bw, -26, sweatW), lo: lerp(lerp(-17, -22, scratchW), -14, sweatW),
      ri: lerp(lerp(-16, -12, scratchW), -26, sweatW),      ro: lerp(lerp(-17, -17, scratchW), -14, sweatW),
    };
    for (const key of Object.keys(tb)) {
      const goal = lerp(tb[key], key.endsWith('i') ? -24 : -19, cookW);
      brows[key] += (goal - brows[key]) * k(14);
    }
    browL.setAttribute('d', 'M-27 ' + brows.lo.toFixed(1) + ' Q-17 ' + ((brows.lo + brows.li) / 2 - 3).toFixed(1) + ' -8 ' + brows.li.toFixed(1));
    browR.setAttribute('d', 'M27 ' + brows.ro.toFixed(1) + ' Q17 ' + ((brows.ro + brows.ri) / 2 - 3).toFixed(1) + ' 8 ' + brows.ri.toFixed(1));

    // --- face: blinking ---
    let lid = 0;
    if (!cooked) {
      if (blinkStart < 0 && time >= blinkAt) {
        blinkStart = time;
        playOnce('blink');
      }
      if (blinkStart >= 0) {
        const bp = (time - blinkStart) / BLINK_DUR;
        if (bp >= 1) {
          blinkStart = -1;
          blinkAt = time + (Math.random() < 0.2 ? 0.25 : 2 + Math.random() * 3);
        } else {
          lid = 1 - Math.abs(2 * bp - 1);
        }
      }
    }
    lid = Math.round(lid * 50) / 50;
    if (lid !== lastLid) {
      lastLid = lid;
      lids.forEach((el) => el.setAttribute('transform', 'translate(0 -10) scale(1 ' + lid + ')'));
    }

    // --- face: pupils (drift / look up and around / dart) ---
    if (sweatW > 0.5 && time >= dartAt) {
      const spots = [[-4, 0], [4, 0], [-3.5, -3], [3.5, -3], [0, 3], [-4, 2], [4, 2]];
      const s = choose(spots);
      dartX = s[0]; dartY = s[1];
      dartAt = time + 0.25 + Math.random() * 0.35;
    }
    let gx = noise(time * 0.6 + 200) * 1.6 + (-1.5 * eatW);
    let gy = noise(time * 0.6 + 300) * 1 + (1.5 * eatW);
    gx = lerp(gx, Math.sin(time * 1.1) * 3, scratchW);
    gy = lerp(gy, -2.5, scratchW);
    gx = lerp(gx, dartX, sweatW);
    gy = lerp(gy, dartY, sweatW);
    const pk = k(lerp(10, 28, sweatW));
    pupX += (gx - pupX) * pk;
    pupY += (gy - pupY) * pk;
    pupilBoxes.forEach((el) => el.setAttribute('transform', 'translate(' + pupX.toFixed(2) + ' ' + pupY.toFixed(2) + ')'));

    // --- sweat drops ---
    drops.forEach((el, i) => {
      const ph = (time / 1.25 + i / 3) % 1;
      const startsY = [-33, -36, -30][i], endsY = [8, 12, 4][i];
      const x = [-31, 30, 4][i] + (i === 2 ? Math.sin(time * 2) * 2 : 0);
      const y = lerp(startsY, endsY, ph * ph);
      const fade = ph < 0.15 ? ph / 0.15 : ph > 0.85 ? (1 - ph) / 0.15 : 1;
      el.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') scale(' + (0.9 + 0.3 * ph).toFixed(2) + ')');
      el.style.opacity = (sweatW * fade * (1 - cookW)).toFixed(2);
    });

    // --- scratch motion arcs and the "?" ---
    const hx = rArm.hx, hy = rArm.hy;
    arcsEl.setAttribute('transform', 'translate(' + (hx).toFixed(1) + ' ' + (hy - 6).toFixed(1) + ')');
    const swing = Math.abs(Math.cos(scratchPh));
    arcPaths.forEach((el, i) => {
      const o = i === 2 ? 0 : 1; // only the two outer arcs on the right of the hand
      el.style.opacity = (o * scratchRun * (0.25 + 0.75 * swing) * (i === 1 ? 0.8 : 1)).toFixed(2);
    });
    const qAmt = clamp(scratchW - sweatW * 1.4) * (1 - cookW);
    const pulse = 1 + Math.sin(time * 4) * 0.08 * motion;
    qmark.style.opacity = qAmt.toFixed(2);
    qmark.setAttribute('transform', 'translate(-66 ' + (-206 + Math.sin(time * 2.2) * 2 * motion).toFixed(1) + ') scale(' + pulse.toFixed(3) + ') translate(66 206)');

    // --- face flush (the longer the pressure, the redder) ---
    flushT += ((cooked ? 1 : 0.55 * smooth(PUZZLED_AT, 1, p)) - flushT) * k(3);
    if (Math.abs(flushT - lastFlush) > 0.004) {
      lastFlush = flushT;
      scene.style.setProperty('--skin', mixRgb(FUR_SKIN.skin, FLUSHED.skin, flushT));
      scene.style.setProperty('--muzzle', mixRgb(FUR_SKIN.muzzle, FLUSHED.muzzle, flushT));
    }

    // --- dizzy stars circling the head once it lies on the floor ---
    dizzyW += ((cooked && fallF > 0.8 ? 1 : 0) - dizzyW) * k(6);
    if (dizzyW > 0.02) {
      starsEl.setAttribute('visibility', 'visible');
      const head = chimpToWorld(0, HEAD_Y, a, tx, ty);
      starUses.forEach((el, i) => {
        const ph = time * (reduceMotion ? 1.6 : 3.4) + i * Math.PI * 2 / 3;
        const depth = (Math.sin(ph) + 1) / 2;       // 1 = in front
        const x = head[0] + Math.cos(ph) * 58;
        const y = head[1] - 72 + Math.sin(ph) * 16;
        const sc = (0.75 + 0.55 * depth) * dizzyW;
        el.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + ((time * 140 + i * 40) % 360).toFixed(0) + ') scale(' + sc.toFixed(2) + ')');
        el.style.opacity = (0.55 + 0.45 * depth).toFixed(2);
      });
    } else {
      starsEl.setAttribute('visibility', 'hidden');
    }

    // --- sound loops ---
    driveLoop('chew', running && phase === 'calm' && eatW > 0.5, dt);
    driveLoop('scratch', running && (phase === 'puzzled' || phase === 'sweat'), dt, phase === 'sweat' ? 1.5 : 1);
  }

  // ---------- main loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (running) elapsedMs = Math.max(0, performance.now() - startedAt);

    updateRunningMessage();
    const cooked = isCooked();
    const phase = phaseOf(progress(), cooked);
    updateUI(cooked, phase);
    animateChimp(now / 1000, dt, cooked, phase);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
