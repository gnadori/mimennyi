import {
  formatCompactHu,
  formatDecimalHu,
  formatDimensionValue,
  formatExactRatioHu,
  formatNumberHu,
  generateMatch
} from './game-engine.js?v=2';
import {
  createRoom,
  getRoundAnswers,
  getServerNow,
  initLiveDb,
  isFirebaseConfigured,
  kickPlayer,
  publishPodium,
  publishQuestion,
  publishReveal,
  resetRoomForNewMatch,
  subscribeRoom,
  subscribeRoundAnswers
} from './live-db.js?v=2';
import { scoreRoundForRoom } from './live-scoring.js?v=2';
import { generateRoomPin } from './name-generator.js?v=2';

const BUCKET_LABELS = {
  easy: 'Kézzelfogható',
  medium: 'Közepes lépték',
  grand: 'Óriási lépték'
};

const state = {
  data: null,
  totalRounds: 10,
  secondsPerRound: 30,
  dimensionFilter: 'all',
  pin: null,
  match: [],
  currentRound: -1,
  status: 'setup',
  players: {},
  answersCount: 0,
  endsAt: null,
  revealing: false,
  timerInterval: null,
  unsubRoom: null,
  unsubAnswers: null
};

const el = {
  firebaseNotice: document.getElementById('firebase-notice'),
  loadError: document.getElementById('load-error'),
  loadErrorMsg: document.getElementById('load-error-msg'),

  viewSetup: document.getElementById('view-setup'),
  viewLobby: document.getElementById('view-lobby'),
  viewQuestion: document.getElementById('view-question'),
  viewReveal: document.getElementById('view-reveal'),
  viewPodium: document.getElementById('view-podium'),

  customSeconds: document.getElementById('custom-seconds'),
  hostCategoryPills: document.getElementById('host-category-pills'),
  btnCreateRoom: document.getElementById('btn-create-room'),

  lobbyPin: document.getElementById('lobby-pin'),
  lobbyQr: document.getElementById('lobby-qr'),
  lobbyJoinUrl: document.getElementById('lobby-join-url'),
  lobbyPlayerCount: document.getElementById('lobby-player-count'),
  lobbyPlayersGrid: document.getElementById('lobby-players-grid'),
  btnBackSetup: document.getElementById('btn-back-setup'),
  btnStartMatch: document.getElementById('btn-start-match'),

  hostRoundBadge: document.getElementById('host-round-badge'),
  hostTimerNumber: document.getElementById('host-timer-number'),
  hostTimerFill: document.getElementById('host-timer-fill'),
  hostAnswerCounter: document.getElementById('host-answer-counter'),
  hostDimIcon: document.getElementById('host-dim-icon'),
  hostDimLabel: document.getElementById('host-dim-label'),
  hostDifficultyPill: document.getElementById('host-difficulty-pill'),
  hostPrompt: document.getElementById('host-prompt'),
  hostTargetSvg: document.getElementById('host-target-svg'),
  hostTargetName: document.getElementById('host-target-name'),
  hostTargetNote: document.getElementById('host-target-note'),
  hostUnitSvg: document.getElementById('host-unit-svg'),
  hostUnitName: document.getElementById('host-unit-name'),
  hostUnitNote: document.getElementById('host-unit-note'),
  btnForceReveal: document.getElementById('btn-force-reveal'),

  revealRoundBadge: document.getElementById('reveal-round-badge'),
  revealAnsweredStat: document.getElementById('reveal-answered-stat'),
  rcTargetSvg: document.getElementById('rc-target-svg'),
  rcTargetName: document.getElementById('rc-target-name'),
  rcTargetVal: document.getElementById('rc-target-val'),
  rcRatio: document.getElementById('rc-ratio'),
  rcUnitSvg: document.getElementById('rc-unit-svg'),
  rcUnitName: document.getElementById('rc-unit-name'),
  rcUnitVal: document.getElementById('rc-unit-val'),
  hostLegendActual: document.getElementById('host-legend-actual'),
  hostGuessDots: document.getElementById('host-guess-dots'),
  hostMarkerActual: document.getElementById('host-marker-actual'),
  bestRoundCard: document.getElementById('best-round-card'),
  bestRoundName: document.getElementById('best-round-name'),
  bestRoundDetail: document.getElementById('best-round-detail'),
  hostTop3List: document.getElementById('host-top3-list'),
  btnHostNext: document.getElementById('btn-host-next'),

  podiumStage: document.getElementById('podium-stage'),
  fullRankingWrap: document.getElementById('full-ranking-wrap'),
  fullRankingList: document.getElementById('full-ranking-list'),
  btnRematch: document.getElementById('btn-rematch'),
  btnNewRoom: document.getElementById('btn-new-room'),
  toast: document.getElementById('toast')
};

let toastTimer = null;
function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 2400);
}

function showView(viewName) {
  el.viewSetup.classList.toggle('hidden', viewName !== 'setup');
  el.viewLobby.classList.toggle('hidden', viewName !== 'lobby');
  el.viewQuestion.classList.toggle('hidden', viewName !== 'question');
  el.viewReveal.classList.toggle('hidden', viewName !== 'reveal');
  el.viewPodium.classList.toggle('hidden', viewName !== 'podium');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function stopTimer() {
  if (state.timerInterval) {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
  }
}

function cleanupListeners() {
  stopTimer();
  if (state.unsubAnswers) {
    state.unsubAnswers();
    state.unsubAnswers = null;
  }
  if (state.unsubRoom) {
    state.unsubRoom();
    state.unsubRoom = null;
  }
}

function buildCategoryPills() {
  el.hostCategoryPills.innerHTML = '';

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
    }
    const text = document.createElement('span');
    text.textContent = label;
    btn.appendChild(text);

    btn.addEventListener('click', () => {
      state.dimensionFilter = key;
      for (const n of el.hostCategoryPills.querySelectorAll('.cat-pill')) {
        n.classList.remove('active');
        n.setAttribute('aria-checked', 'false');
      }
      btn.classList.add('active');
      btn.setAttribute('aria-checked', 'true');
    });
    return btn;
  };

  el.hostCategoryPills.appendChild(makePill('all', 'Összes kategória (ajánlott)'));
  for (const [dimKey, dim] of Object.entries(state.data.dimensions)) {
    el.hostCategoryPills.appendChild(makePill(dimKey, dim.label.split(' / ')[0], dim.svg));
  }
}

function buildJoinUrl(pin) {
  const url = new URL('./play.html', window.location.href);
  url.searchParams.set('pin', pin);
  return url.toString();
}

function renderQr(joinUrl) {
  el.lobbyQr.innerHTML = '';
  if (typeof window.qrcode === 'function') {
    const qr = window.qrcode(0, 'M');
    qr.addData(joinUrl);
    qr.make();
    el.lobbyQr.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  } else {
    el.lobbyQr.textContent = 'QR nem elérhető';
  }
}

function renderLobbyPlayers() {
  const entries = Object.entries(state.players || {}).sort(
    ([, a], [, b]) => (a.joinedAt || 0) - (b.joinedAt || 0)
  );
  el.lobbyPlayerCount.textContent = `${entries.length} fő`;
  el.btnStartMatch.disabled = entries.length === 0;

  if (entries.length === 0) {
    el.lobbyPlayersGrid.innerHTML =
      '<div class="players-empty">Várakozás a játékosokra... Olvassátok be a QR-kódot vagy írjátok be a kódot a play.html oldalon.</div>';
    return;
  }

  el.lobbyPlayersGrid.innerHTML = '';
  for (const [playerId, player] of entries) {
    const chip = document.createElement('div');
    chip.className = 'player-chip';
    const nameSpan = document.createElement('span');
    nameSpan.textContent = player.name;
    const kickBtn = document.createElement('button');
    kickBtn.type = 'button';
    kickBtn.className = 'player-kick';
    kickBtn.title = 'Játékos eltávolítása';
    kickBtn.textContent = '×';
    kickBtn.addEventListener('click', () => {
      kickPlayer(state.pin, playerId).catch(() => showToast('Nem sikerült eltávolítani.'));
    });
    chip.append(nameSpan, kickBtn);
    el.lobbyPlayersGrid.appendChild(chip);
  }
}

function updateAnswerCounter() {
  const totalPlayers = Object.keys(state.players || {}).length;
  el.hostAnswerCounter.textContent = `${state.answersCount} / ${totalPlayers} válasz`;
}

async function createAndOpenLobby() {
  if (!isFirebaseConfigured()) {
    el.firebaseNotice.classList.remove('hidden');
    return;
  }
  const rawSec = Number(el.customSeconds.value);
  state.secondsPerRound = Number.isFinite(rawSec) ? Math.min(180, Math.max(10, Math.round(rawSec))) : 30;
  el.customSeconds.value = String(state.secondsPerRound);

  el.btnCreateRoom.disabled = true;
  try {
    initLiveDb();
    let pin = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = generateRoomPin();
      const created = await createRoom(candidate, {
        status: 'lobby',
        totalRounds: state.totalRounds,
        secondsPerRound: state.secondsPerRound,
        dimensionFilter: state.dimensionFilter,
        currentRound: -1,
        endsAt: null
      });
      if (created) {
        pin = candidate;
        break;
      }
    }
    if (!pin) throw new Error('Nem sikerült szabad szobakódot találni.');

    cleanupListeners();
    state.pin = pin;
    state.players = {};
    state.status = 'lobby';
    state.match = [];
    state.currentRound = -1;

    el.lobbyPin.textContent = pin;
    const joinUrl = buildJoinUrl(pin);
    el.lobbyJoinUrl.textContent = joinUrl.replace(/^https?:\/\//, '');
    renderQr(joinUrl);
    renderLobbyPlayers();

    state.unsubRoom = subscribeRoom(pin, (room) => {
      if (!room) return;
      state.players = room.players || {};
      if (state.status === 'lobby') {
        renderLobbyPlayers();
      } else if (state.status === 'question') {
        updateAnswerCounter();
      }
    });

    showView('lobby');
  } catch (err) {
    console.error(err);
    showToast('Hiba a szoba létrehozásakor.');
  } finally {
    el.btnCreateRoom.disabled = false;
  }
}

async function startMatch() {
  if (!state.data || Object.keys(state.players).length === 0) return;
  state.match = generateMatch(state.data, {
    rounds: state.totalRounds,
    dimensionFilter: state.dimensionFilter
  });
  state.currentRound = 0;
  await launchRound(0);
}

async function launchRound(roundIndex) {
  const round = state.match[roundIndex];
  if (!round) return;

  stopTimer();
  if (state.unsubAnswers) {
    state.unsubAnswers();
    state.unsubAnswers = null;
  }

  state.currentRound = roundIndex;
  state.status = 'question';
  state.answersCount = 0;
  state.revealing = false;

  const endsAt = getServerNow() + state.secondsPerRound * 1000;
  state.endsAt = endsAt;

  el.hostRoundBadge.textContent = `${roundIndex + 1} / ${state.match.length}. kör`;
  el.hostDimIcon.src = `./${round.dimension.svg}`;
  el.hostDimLabel.textContent = round.dimension.label;
  el.hostDifficultyPill.textContent = BUCKET_LABELS[round.bucket] || 'Vegyes';
  el.hostDifficultyPill.className = `difficulty-pill bucket-${round.bucket}`;
  el.hostPrompt.textContent = round.prompt;

  el.hostTargetSvg.src = `./${round.target.svg}`;
  el.hostTargetSvg.alt = round.target.name;
  el.hostTargetName.textContent = round.target.name;
  el.hostTargetNote.textContent = round.targetNote || '';
  el.hostTargetNote.classList.toggle('hidden', !round.targetNote);

  el.hostUnitSvg.src = `./${round.unit.svg}`;
  el.hostUnitSvg.alt = round.unit.name;
  el.hostUnitName.textContent = round.unit.name;
  el.hostUnitNote.textContent = round.unitNote || '';
  el.hostUnitNote.classList.toggle('hidden', !round.unitNote);

  updateAnswerCounter();
  el.btnForceReveal.disabled = false;
  showView('question');

  await publishQuestion(
    state.pin,
    roundIndex,
    {
      roundNumber: roundIndex + 1,
      dimKey: round.dimKey,
      dimLabel: round.dimension.label,
      prompt: round.prompt,
      targetName: round.target.name,
      unitName: round.unit.name
    },
    endsAt
  );

  // Listen to live answers for this round
  state.unsubAnswers = subscribeRoundAnswers(state.pin, roundIndex, (answers) => {
    const count = Object.keys(answers || {}).length;
    state.answersCount = count;
    updateAnswerCounter();

    const totalPlayers = Object.keys(state.players || {}).length;
    if (state.status === 'question' && totalPlayers > 0 && count >= totalPlayers) {
      triggerReveal();
    }
  });

  // Start server-synced countdown bar
  const totalMs = state.secondsPerRound * 1000;
  const tick = () => {
    const remainingMs = Math.max(0, state.endsAt - getServerNow());
    const remainingSec = Math.ceil(remainingMs / 1000);
    const pct = (remainingMs / totalMs) * 100;

    el.hostTimerNumber.textContent = `${remainingSec} mp`;
    el.hostTimerFill.style.width = `${pct}%`;

    const isDanger = remainingSec <= 3;
    const isWarn = !isDanger && remainingSec <= 6;
    el.hostTimerNumber.classList.toggle('danger', isDanger);
    el.hostTimerNumber.classList.toggle('warning', isWarn);
    el.hostTimerFill.classList.toggle('danger', isDanger);
    el.hostTimerFill.classList.toggle('warning', isWarn);

    if (remainingMs <= 0) {
      triggerReveal();
    }
  };
  tick();
  state.timerInterval = setInterval(tick, 150);
}

async function triggerReveal() {
  if (state.revealing || state.status !== 'question') return;
  state.revealing = true;
  stopTimer();
  el.btnForceReveal.disabled = true;

  if (state.unsubAnswers) {
    state.unsubAnswers();
    state.unsubAnswers = null;
  }

  try {
    const round = state.match[state.currentRound];
    const answers = await getRoundAnswers(state.pin, state.currentRound);
    const scored = scoreRoundForRoom(state.players, answers, round.actual);

    const targetFormatted = formatDimensionValue(round.targetValue, round.dimKey);
    const unitFormatted = formatDimensionValue(round.unitValue, round.dimKey);

    const revealPayload = {
      roundNumber: state.currentRound + 1,
      actual: round.actual,
      targetFormatted,
      unitFormatted,
      top3: scored.top3,
      totalPlayers: scored.leaderboard.length,
      answeredCount: scored.guessDistribution.length
    };

    await publishReveal(state.pin, revealPayload, scored.updatedPlayers);

    state.players = scored.updatedPlayers;
    state.status = 'reveal';
    renderRevealView(round, targetFormatted, unitFormatted, scored);
  } catch (err) {
    console.error(err);
    showToast('Hiba a kiértékelés során.');
    state.revealing = false;
    el.btnForceReveal.disabled = false;
  }
}

function renderRevealView(round, targetFormatted, unitFormatted, scored) {
  el.revealRoundBadge.textContent = `${state.currentRound + 1} / ${state.match.length}. kör eredmény`;
  el.revealAnsweredStat.textContent = `${scored.guessDistribution.length} / ${scored.leaderboard.length} válasz`;

  el.rcTargetSvg.src = `./${round.target.svg}`;
  el.rcTargetName.textContent = round.target.name;
  el.rcTargetVal.textContent = targetFormatted;
  el.rcRatio.textContent = `${formatExactRatioHu(round.actual)}×`;
  el.rcUnitSvg.src = `./${round.unit.svg}`;
  el.rcUnitName.textContent = round.unit.name;
  el.rcUnitVal.textContent = unitFormatted;

  // Log scale dots for all guesses + true answer marker
  el.hostLegendActual.textContent = `${formatCompactHu(round.actual)}×`;
  const actualPct = (Math.min(9, Math.max(0, Math.log10(round.actual))) / 9) * 100;
  el.hostMarkerActual.style.left = `${actualPct}%`;

  el.hostGuessDots.innerHTML = '';
  for (const g of scored.guessDistribution) {
    if (!Number.isFinite(g) || g <= 0) continue;
    const pct = (Math.min(9, Math.max(0, Math.log10(g))) / 9) * 100;
    const dot = document.createElement('span');
    dot.className = 'guess-dot-cloud';
    dot.style.left = `${pct}%`;
    el.hostGuessDots.appendChild(dot);
  }

  // Round best player card
  if (scored.roundBestPlayer) {
    const bp = scored.roundBestPlayer;
    el.bestRoundName.textContent = bp.name;
    const diffText =
      bp.lastDirection === 'exact'
        ? '±5%-on belüli telitalálat'
        : `Tipp: ${formatCompactHu(bp.lastGuess)}×`;
    el.bestRoundDetail.textContent = `+${formatNumberHu(bp.lastPoints)} pont — ${diffText}`;
    el.bestRoundCard.classList.remove('hidden');
  } else {
    el.bestRoundCard.classList.add('hidden');
  }

  // Top 3 leaderboard
  el.hostTop3List.innerHTML = '';
  for (const entry of scored.top3) {
    const row = document.createElement('div');
    const visualRank = Math.min(3, entry.rank);
    row.className = `top3-row rank-${visualRank}`;

    const medal = document.createElement('div');
    medal.className = 'rank-medal';
    medal.textContent = `${entry.rank}`;

    const info = document.createElement('div');
    const nameEl = document.createElement('div');
    nameEl.className = 'top3-name';
    nameEl.textContent = entry.name;
    const deltaEl = document.createElement('div');
    deltaEl.className = 'top3-delta';
    deltaEl.textContent =
      entry.lastGuess !== null ? `+${formatNumberHu(entry.lastPoints)} pont ebben a körben` : 'Nem válaszolt';
    info.append(nameEl, deltaEl);

    const scoreEl = document.createElement('div');
    scoreEl.className = 'top3-score';
    scoreEl.textContent = `${formatNumberHu(entry.totalScore)} pt`;

    row.append(medal, info, scoreEl);
    el.hostTop3List.appendChild(row);
  }

  const isLast = state.currentRound >= state.match.length - 1;
  el.btnHostNext.textContent = isLast ? 'Eredményhirdetés / Dobogó →' : 'Következő kérdés →';
  showView('reveal');
}

async function handleNextStep() {
  if (state.status !== 'reveal') return;
  if (state.currentRound >= state.match.length - 1) {
    await showPodiumView();
  } else {
    await launchRound(state.currentRound + 1);
  }
}

async function showPodiumView() {
  state.status = 'podium';
  await publishPodium(state.pin);

  const sorted = Object.entries(state.players || {})
    .map(([id, p]) => ({ id, ...p }))
    .sort((a, b) => {
      if ((b.totalScore || 0) !== (a.totalScore || 0)) return (b.totalScore || 0) - (a.totalScore || 0);
      return (a.joinedAt || 0) - (b.joinedAt || 0);
    });

  // Podium order: [2nd (left), 1st (center), 3rd (right)]
  el.podiumStage.innerHTML = '';
  const slots = [];
  if (sorted[1]) slots.push({ place: 2, player: sorted[1] });
  if (sorted[0]) slots.push({ place: 1, player: sorted[0] });
  if (sorted[2]) slots.push({ place: 3, player: sorted[2] });

  for (const slot of slots) {
    const col = document.createElement('div');
    col.className = `podium-col place-${slot.place}`;

    const name = document.createElement('div');
    name.className = 'podium-name';
    name.textContent = slot.player.name;

    const score = document.createElement('div');
    score.className = 'podium-score';
    score.textContent = `${formatNumberHu(slot.player.totalScore || 0)} pont`;

    const pillar = document.createElement('div');
    pillar.className = 'podium-pillar';
    pillar.textContent = `${slot.player.rank || slot.place}`;

    col.append(name, score, pillar);
    el.podiumStage.appendChild(col);
  }

  // Full ranking list if > 3 players (or show all for clarity)
  if (sorted.length > 3) {
    el.fullRankingList.innerHTML = '';
    for (const p of sorted) {
      const row = document.createElement('div');
      row.className = 'full-rank-row';
      const pos = document.createElement('div');
      pos.className = 'full-rank-pos';
      pos.textContent = `${p.rank}.`;
      const name = document.createElement('div');
      name.textContent = p.name;
      const score = document.createElement('div');
      score.className = 'full-rank-score';
      score.textContent = `${formatNumberHu(p.totalScore || 0)} pt`;
      row.append(pos, name, score);
      el.fullRankingList.appendChild(row);
    }
    el.fullRankingWrap.classList.remove('hidden');
  } else {
    el.fullRankingWrap.classList.add('hidden');
  }

  showView('podium');
}

async function handleRematch() {
  if (!state.pin) return;
  const resetPlayers = {};
  for (const [id, p] of Object.entries(state.players || {})) {
    resetPlayers[id] = {
      name: p.name,
      joinedAt: p.joinedAt || getServerNow(),
      totalScore: 0,
      answeredRounds: 0,
      sumLogError: 0,
      lastPoints: 0,
      lastGuess: null,
      lastLogError: null,
      lastFactor: null,
      lastDirection: 'none',
      lastTierLabel: '',
      lastTierColor: 'emerald',
      rank: 1
    };
  }
  state.players = resetPlayers;
  state.status = 'lobby';
  state.currentRound = -1;
  await resetRoomForNewMatch(
    state.pin,
    {
      totalRounds: state.totalRounds,
      secondsPerRound: state.secondsPerRound,
      dimensionFilter: state.dimensionFilter
    },
    resetPlayers
  );
  renderLobbyPlayers();
  showView('lobby');
}

function wireEvents() {
  for (const btn of document.querySelectorAll('#round-presets .preset-btn')) {
    btn.addEventListener('click', () => {
      state.totalRounds = Number(btn.dataset.rounds);
      for (const b of document.querySelectorAll('#round-presets .preset-btn')) b.classList.remove('active');
      btn.classList.add('active');
    });
  }

  for (const btn of document.querySelectorAll('#seconds-presets .preset-btn')) {
    btn.addEventListener('click', () => {
      const sec = Number(btn.dataset.seconds);
      state.secondsPerRound = sec;
      el.customSeconds.value = String(sec);
      for (const b of document.querySelectorAll('#seconds-presets .preset-btn')) b.classList.remove('active');
      btn.classList.add('active');
    });
  }

  el.customSeconds.addEventListener('input', () => {
    const val = Number(el.customSeconds.value);
    for (const b of document.querySelectorAll('#seconds-presets .preset-btn')) {
      b.classList.toggle('active', Number(b.dataset.seconds) === val);
    }
  });

  el.btnCreateRoom.addEventListener('click', createAndOpenLobby);
  el.btnBackSetup.addEventListener('click', () => {
    cleanupListeners();
    state.status = 'setup';
    showView('setup');
  });
  el.btnStartMatch.addEventListener('click', startMatch);
  el.btnForceReveal.addEventListener('click', triggerReveal);
  el.btnHostNext.addEventListener('click', handleNextStep);
  el.btnRematch.addEventListener('click', handleRematch);
  el.btnNewRoom.addEventListener('click', () => {
    cleanupListeners();
    state.status = 'setup';
    state.pin = null;
    showView('setup');
  });
}

async function init() {
  wireEvents();

  if (!isFirebaseConfigured()) {
    el.firebaseNotice.classList.remove('hidden');
  }

  try {
    const res = await fetch('./mimennyi.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.data = await res.json();
    buildCategoryPills();
    el.btnCreateRoom.disabled = !isFirebaseConfigured();
  } catch (err) {
    console.error(err);
    el.loadErrorMsg.textContent = 'Nem sikerült betölteni a mimennyi.json fájlt.';
    el.loadError.classList.remove('hidden');
  }
}

init();
