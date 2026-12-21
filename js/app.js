import {
  MAX_RATIO,
  MAX_ROUND_POINTS,
  ROUNDS_PER_MATCH,
  calculateScore,
  formatCompactHu,
  formatDecimalHu,
  formatDimensionValue,
  formatExactRatioHu,
  formatNumberHu,
  generateMatch,
  getFinalRank,
  parseGuessInput,
  roundToNiceSigFigs
} from './game-engine.js';

const HIGHSCORE_KEY = 'mimennyi_highscore_v1';

const TICK_DEFS = [
  { exp: 0, label: '1' },
  { exp: 1, label: '10' },
  { exp: 2, label: '100' },
  { exp: 3, label: '1e' },
  { exp: 4, label: '10e' },
  { exp: 5, label: '100e' },
  { exp: 6, label: '1M' },
  { exp: 7, label: '10M' },
  { exp: 8, label: '100M' },
  { exp: 9, label: '1Mrd' }
];

const BUCKET_LABELS = {
  easy: 'Kézzelfogható',
  medium: 'Közepes lépték',
  grand: 'Óriási lépték'
};

const state = {
  data: null,
  dimensionFilter: 'all',
  match: [],
  currentIndex: 0,
  results: [],
  totalScore: 0,
  phase: 'start', // 'start' | 'guessing' | 'revealed' | 'summary'
  currentGuess: 100
};

const el = {
  loadError: document.getElementById('load-error'),
  screenStart: document.getElementById('screen-start'),
  screenGame: document.getElementById('screen-game'),
  screenSummary: document.getElementById('screen-summary'),

  highscoreChip: document.getElementById('highscore-chip'),
  highscoreValue: document.getElementById('highscore-value'),
  categoryPills: document.getElementById('category-pills'),
  btnStart: document.getElementById('btn-start'),

  btnHome: document.getElementById('btn-home'),
  progressDots: document.getElementById('progress-dots'),
  roundCounter: document.getElementById('round-counter'),
  liveScore: document.getElementById('live-score'),

  dimIcon: document.getElementById('dim-icon'),
  dimLabel: document.getElementById('dim-label'),
  difficultyPill: document.getElementById('difficulty-pill'),
  questionPrompt: document.getElementById('question-prompt'),

  targetSvg: document.getElementById('target-svg'),
  targetName: document.getElementById('target-name'),
  targetNote: document.getElementById('target-note'),
  targetValue: document.getElementById('target-value'),

  unitSvg: document.getElementById('unit-svg'),
  unitName: document.getElementById('unit-name'),
  unitNote: document.getElementById('unit-note'),
  unitValue: document.getElementById('unit-value'),

  bridgeMultiplier: document.getElementById('bridge-multiplier'),

  guessPanel: document.getElementById('guess-panel'),
  guessInput: document.getElementById('guess-input'),
  guessReadable: document.getElementById('guess-readable'),
  guessSlider: document.getElementById('guess-slider'),
  sliderTicks: document.getElementById('slider-ticks'),
  btnSubmit: document.getElementById('btn-submit'),
  inputError: document.getElementById('input-error'),

  revealPanel: document.getElementById('reveal-panel'),
  revealScoreBox: document.querySelector('.reveal-score-box'),
  revealPoints: document.getElementById('reveal-points'),
  revealTier: document.getElementById('reveal-tier'),
  revealDiff: document.getElementById('reveal-diff'),
  revealCalc: document.getElementById('reveal-calc'),
  legendGuess: document.getElementById('legend-guess'),
  legendActual: document.getElementById('legend-actual'),
  logSpan: document.getElementById('log-span'),
  markerGuess: document.getElementById('marker-guess'),
  markerActual: document.getElementById('marker-actual'),
  btnNext: document.getElementById('btn-next'),

  summaryEmoji: document.getElementById('summary-emoji'),
  newRecordBadge: document.getElementById('new-record-badge'),
  summaryRank: document.getElementById('summary-rank'),
  summaryDesc: document.getElementById('summary-desc'),
  summaryTotal: document.getElementById('summary-total'),
  summaryAvgFactor: document.getElementById('summary-avg-factor'),
  summaryBestRound: document.getElementById('summary-best-round'),
  summaryHighscore: document.getElementById('summary-highscore'),
  btnPlayAgain: document.getElementById('btn-play-again'),
  btnShare: document.getElementById('btn-share'),
  btnChooseCategory: document.getElementById('btn-choose-category'),
  summaryBreakdown: document.getElementById('summary-breakdown'),

  toast: document.getElementById('toast')
};

function getHighScore() {
  try {
    const val = Number(localStorage.getItem(HIGHSCORE_KEY));
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

function setHighScore(score) {
  try {
    localStorage.setItem(HIGHSCORE_KEY, String(score));
  } catch {
    // ignore storage errors
  }
}

function updateHighScoreChip() {
  const hs = getHighScore();
  if (hs > 0) {
    el.highscoreValue.textContent = formatNumberHu(hs);
    el.highscoreChip.classList.remove('hidden');
  } else {
    el.highscoreChip.classList.add('hidden');
  }
}

function showScreen(name) {
  el.screenStart.classList.toggle('hidden', name !== 'start');
  el.screenGame.classList.toggle('hidden', name !== 'game');
  el.screenSummary.classList.toggle('hidden', name !== 'summary');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

let toastTimer = null;
function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.classList.add('hidden');
  }, 2400);
}

function buildCategoryPills() {
  el.categoryPills.innerHTML = '';

  const makePill = (key, label, svgPath = null) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cat-pill' + (state.dimensionFilter === key ? ' active' : '');
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(state.dimensionFilter === key));
    if (svgPath) {
      const img = document.createElement('img');
      img.src = `./${svgPath}`;
      img.alt = '';
      btn.appendChild(img);
    } else {
      const span = document.createElement('span');
      span.textContent = '🎲';
      btn.appendChild(span);
    }
    const text = document.createElement('span');
    text.textContent = label;
    btn.appendChild(text);

    btn.addEventListener('click', () => {
      state.dimensionFilter = key;
      for (const node of el.categoryPills.querySelectorAll('.cat-pill')) {
        node.classList.remove('active');
        node.setAttribute('aria-checked', 'false');
      }
      btn.classList.add('active');
      btn.setAttribute('aria-checked', 'true');
    });
    return btn;
  };

  el.categoryPills.appendChild(makePill('all', 'Összes kategória (ajánlott)'));
  for (const [dimKey, dim] of Object.entries(state.data.dimensions)) {
    const shortLabel = dim.label.split(' / ')[0];
    el.categoryPills.appendChild(makePill(dimKey, shortLabel, dim.svg));
  }
}

function buildSliderTicks() {
  el.sliderTicks.innerHTML = '';
  for (const tick of TICK_DEFS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'slider-tick';
    btn.textContent = tick.label;
    btn.addEventListener('click', () => {
      setGuessValue(Math.pow(10, tick.exp), true);
    });
    el.sliderTicks.appendChild(btn);
  }
}

function setGuessValue(val, syncInput = true) {
  const clamped = Math.min(MAX_RATIO, Math.max(1, val));
  state.currentGuess = clamped;
  const logPos = Math.min(9, Math.max(0, Math.log10(clamped)));
  el.guessSlider.value = String(logPos);
  el.guessReadable.textContent = formatCompactHu(clamped);
  el.inputError.classList.add('hidden');
  if (syncInput) {
    el.guessInput.value = formatExactRatioHu(clamped);
  }
}

function renderProgressDots() {
  el.progressDots.innerHTML = '';
  for (let i = 0; i < state.match.length; i++) {
    const dot = document.createElement('span');
    dot.className = 'progress-dot';
    if (i < state.results.length) {
      dot.classList.add(`tier-${state.results[i].score.tierColor}`);
    } else if (i === state.currentIndex && state.phase !== 'summary') {
      dot.classList.add('current');
    }
    el.progressDots.appendChild(dot);
  }
  const roundNum = Math.min(state.currentIndex + 1, state.match.length);
  el.roundCounter.textContent = `${roundNum} / ${state.match.length}. kör`;
  el.liveScore.textContent = formatNumberHu(state.totalScore);
}

function startMatch() {
  if (!state.data) return;
  state.match = generateMatch(state.data, {
    rounds: ROUNDS_PER_MATCH,
    dimensionFilter: state.dimensionFilter
  });
  state.currentIndex = 0;
  state.results = [];
  state.totalScore = 0;
  showScreen('game');
  renderCurrentRound();
}

function renderCurrentRound() {
  const round = state.match[state.currentIndex];
  if (!round) return;

  state.phase = 'guessing';
  renderProgressDots();

  el.dimIcon.src = `./${round.dimension.svg}`;
  el.dimLabel.textContent = round.dimension.label;
  el.difficultyPill.textContent = BUCKET_LABELS[round.bucket] || 'Vegyes';
  el.difficultyPill.className = `difficulty-pill bucket-${round.bucket}`;
  el.questionPrompt.textContent = round.prompt;

  el.targetSvg.src = `./${round.target.svg}`;
  el.targetSvg.alt = round.target.name;
  el.targetName.textContent = round.target.name;
  if (round.targetNote) {
    el.targetNote.textContent = round.targetNote;
    el.targetNote.classList.remove('hidden');
  } else {
    el.targetNote.classList.add('hidden');
  }
  el.targetValue.classList.add('hidden');
  el.targetValue.textContent = '';

  el.unitSvg.src = `./${round.unit.svg}`;
  el.unitSvg.alt = round.unit.name;
  el.unitName.textContent = round.unit.name;
  if (round.unitNote) {
    el.unitNote.textContent = round.unitNote;
    el.unitNote.classList.remove('hidden');
  } else {
    el.unitNote.classList.add('hidden');
  }
  el.unitValue.classList.add('hidden');
  el.unitValue.textContent = '';

  el.bridgeMultiplier.textContent = '? ×';
  el.bridgeMultiplier.classList.remove('revealed');

  // Neutral starting guess at 1 000 (middle-ish of log scale)
  setGuessValue(1000, true);
  el.guessPanel.classList.remove('hidden');
  el.revealPanel.classList.add('hidden');
  el.inputError.classList.add('hidden');
}

function submitGuess() {
  if (state.phase !== 'guessing') return;
  const parsed = parseGuessInput(el.guessInput.value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    el.inputError.classList.remove('hidden');
    el.guessInput.focus();
    return;
  }

  const round = state.match[state.currentIndex];
  const score = calculateScore(parsed, round.actual);

  state.phase = 'revealed';
  state.currentGuess = parsed;
  state.totalScore += score.points;
  state.results.push({ round, guess: parsed, score });

  renderProgressDots();

  // Reveal values on cards
  const targetFormatted = formatDimensionValue(round.targetValue, round.dimKey);
  const unitFormatted = formatDimensionValue(round.unitValue, round.dimKey);
  el.targetValue.textContent = targetFormatted;
  el.targetValue.classList.remove('hidden');
  el.unitValue.textContent = unitFormatted;
  el.unitValue.classList.remove('hidden');

  el.bridgeMultiplier.textContent = `${formatCompactHu(round.actual)}×`;
  el.bridgeMultiplier.classList.add('revealed');

  // Verdict details
  el.revealScoreBox.className = `reveal-score-box tier-${score.tierColor}`;
  el.revealPoints.textContent = `+${formatNumberHu(score.points)}`;
  el.revealTier.textContent = `${score.emoji} ${score.tierLabel}`;

  if (score.direction === 'exact') {
    el.revealDiff.textContent = '±5%-on belül eltaláltad — tökéletes becslés!';
  } else {
    const dirWord = score.direction === 'high' ? 'nagyobb' : 'kisebb';
    const factorStr =
      score.factor < 10 ? formatDecimalHu(score.factor, 1) : formatCompactHu(score.factor);
    el.revealDiff.textContent = `A tipped ${factorStr}× ${dirWord} volt a valós értéknél.`;
  }

  el.revealCalc.textContent = `${targetFormatted} ÷ ${unitFormatted} = ${formatExactRatioHu(round.actual)}×`;

  // Log scale markers (0..9 => 0%..100%)
  const guessPct = (Math.min(9, Math.max(0, Math.log10(parsed))) / 9) * 100;
  const actualPct = (Math.min(9, Math.max(0, Math.log10(round.actual))) / 9) * 100;
  el.legendGuess.textContent = `${formatCompactHu(parsed)}×`;
  el.legendActual.textContent = `${formatCompactHu(round.actual)}×`;
  el.markerGuess.style.left = `${guessPct}%`;
  el.markerActual.style.left = `${actualPct}%`;
  el.logSpan.style.left = `${Math.min(guessPct, actualPct)}%`;
  el.logSpan.style.width = `${Math.abs(actualPct - guessPct)}%`;

  const isLast = state.currentIndex >= state.match.length - 1;
  el.btnNext.textContent = isLast ? 'Végeredmény →' : 'Következő kör →';

  el.guessPanel.classList.add('hidden');
  el.revealPanel.classList.remove('hidden');
}

function nextRound() {
  if (state.phase !== 'revealed') return;
  if (state.currentIndex >= state.match.length - 1) {
    showSummary();
  } else {
    state.currentIndex++;
    renderCurrentRound();
  }
}

function showSummary() {
  state.phase = 'summary';
  const maxTotal = state.match.length * MAX_ROUND_POINTS;
  const rank = getFinalRank(state.totalScore, maxTotal);

  const prevHs = getHighScore();
  const isNewRecord = state.totalScore > prevHs;
  if (isNewRecord) {
    setHighScore(state.totalScore);
  }
  const displayHs = Math.max(prevHs, state.totalScore);
  updateHighScoreChip();

  el.summaryEmoji.textContent = rank.emoji;
  el.newRecordBadge.classList.toggle('hidden', !isNewRecord || state.totalScore === 0);
  el.summaryRank.textContent = rank.title;
  el.summaryDesc.textContent = rank.desc;
  el.summaryTotal.textContent = formatNumberHu(state.totalScore);

  const avgLogErr =
    state.results.reduce((sum, r) => sum + (Number.isFinite(r.score.logError) ? r.score.logError : 2), 0) /
    Math.max(1, state.results.length);
  const geomAvgFactor = Math.pow(10, avgLogErr);
  el.summaryAvgFactor.textContent =
    geomAvgFactor < 10 ? `${formatDecimalHu(geomAvgFactor, 1)}×` : `${formatCompactHu(geomAvgFactor)}×`;

  const bestRound = state.results.reduce(
    (best, r) => (r.score.points > best.score.points ? r : best),
    state.results[0]
  );
  el.summaryBestRound.textContent = bestRound
    ? `${formatNumberHu(bestRound.score.points)} pt (${bestRound.round.roundNumber}. kör)`
    : '–';
  el.summaryHighscore.textContent = `${formatNumberHu(displayHs)} pt`;

  el.summaryBreakdown.innerHTML = '';
  for (const item of state.results) {
    const row = document.createElement('div');
    row.className = 'breakdown-row';

    const num = document.createElement('div');
    num.className = 'bd-num';
    num.textContent = `${item.round.roundNumber}.`;

    const thumbs = document.createElement('div');
    thumbs.className = 'bd-thumbs';
    const imgT = document.createElement('img');
    imgT.src = `./${item.round.target.svg}`;
    imgT.alt = '';
    const imgU = document.createElement('img');
    imgU.src = `./${item.round.unit.svg}`;
    imgU.alt = '';
    thumbs.append(imgT, imgU);

    const info = document.createElement('div');
    info.className = 'bd-info';
    const title = document.createElement('div');
    title.className = 'bd-title';
    title.textContent = `${item.round.target.name} ÷ ${item.round.unit.name}`;
    const detail = document.createElement('div');
    detail.className = 'bd-detail';
    detail.textContent = `${item.round.dimension.label.split(' / ')[0]} · Tipp: ${formatCompactHu(item.guess)}× · Valós: ${formatCompactHu(item.round.actual)}×`;
    info.append(title, detail);

    const pts = document.createElement('div');
    pts.className = `bd-pts tier-${item.score.tierColor}`;
    pts.textContent = `${formatNumberHu(item.score.points)} pt`;

    row.append(num, thumbs, info, pts);
    el.summaryBreakdown.appendChild(row);
  }

  showScreen('summary');
}

async function copyShareText() {
  const emojis = state.results.map((r) => r.score.emoji).join('');
  const maxTotal = state.match.length * MAX_ROUND_POINTS;
  const text = `Mi mennyi? — ${formatNumberHu(state.totalScore)} / ${formatNumberHu(maxTotal)} pont\n${emojis}`;
  try {
    await navigator.clipboard.writeText(text);
    showToast('Eredmény vágólapra másolva! 📋');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast('Eredmény vágólapra másolva! 📋');
  }
}

function wireEvents() {
  el.btnStart.addEventListener('click', startMatch);
  el.btnPlayAgain.addEventListener('click', startMatch);
  el.btnChooseCategory.addEventListener('click', () => {
    state.phase = 'start';
    updateHighScoreChip();
    showScreen('start');
  });
  el.btnHome.addEventListener('click', () => {
    state.phase = 'start';
    updateHighScoreChip();
    showScreen('start');
  });

  el.guessSlider.addEventListener('input', () => {
    const exp = Number(el.guessSlider.value);
    const niceVal = roundToNiceSigFigs(Math.pow(10, exp), 3);
    state.currentGuess = niceVal;
    el.guessInput.value = formatExactRatioHu(niceVal);
    el.guessReadable.textContent = formatCompactHu(niceVal);
    el.inputError.classList.add('hidden');
  });

  el.guessInput.addEventListener('input', () => {
    const parsed = parseGuessInput(el.guessInput.value);
    if (Number.isFinite(parsed) && parsed > 0) {
      state.currentGuess = parsed;
      const logPos = Math.min(9, Math.max(0, Math.log10(parsed)));
      el.guessSlider.value = String(logPos);
      el.guessReadable.textContent = formatCompactHu(parsed);
      el.inputError.classList.add('hidden');
    } else {
      el.guessReadable.textContent = '–';
    }
  });

  for (const btn of document.querySelectorAll('.btn-nudge')) {
    btn.addEventListener('click', () => {
      const mult = Number(btn.dataset.mult);
      const base = parseGuessInput(el.guessInput.value);
      const current = Number.isFinite(base) && base > 0 ? base : state.currentGuess;
      const next = roundToNiceSigFigs(current * mult, 3);
      setGuessValue(next, true);
    });
  }

  el.btnSubmit.addEventListener('click', submitGuess);
  el.btnNext.addEventListener('click', nextRound);
  el.btnShare.addEventListener('click', copyShareText);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (state.phase === 'guessing') {
      e.preventDefault();
      submitGuess();
    } else if (state.phase === 'revealed') {
      e.preventDefault();
      nextRound();
    }
  });
}

async function init() {
  buildSliderTicks();
  wireEvents();
  updateHighScoreChip();

  try {
    const res = await fetch('./mimennyi.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    buildCategoryPills();
    el.btnStart.disabled = false;
  } catch (err) {
    console.error('Failed to load mimennyi.json:', err);
    el.loadError.classList.remove('hidden');
  }
}

init();
