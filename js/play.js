import {
  MAX_RATIO,
  MAX_ROUND_POINTS,
  formatCompactHu,
  formatExactRatioHu,
  formatNumberHu,
  getFinalRank,
  parseGuessInput,
  roundToNiceSigFigs
} from './game-engine.js';
import {
  getRoomPlayers,
  getServerNow,
  initLiveDb,
  isFirebaseConfigured,
  joinRoom,
  roomExists,
  submitAnswer,
  subscribeRoom
} from './live-db.js';
import { generatePlayerName } from './name-generator.js';

const PLAYER_STORAGE_PREFIX = 'mimennyi_live_player_';

const TICK_DEFS = [
  { exp: 0, label: '1' },
  { exp: 2, label: '100' },
  { exp: 4, label: '10e' },
  { exp: 6, label: '1M' },
  { exp: 8, label: '100M' },
  { exp: 9, label: '1Mrd' }
];

const state = {
  pin: null,
  playerId: null,
  playerName: '',
  currentRound: -1,
  totalRounds: 10,
  secondsPerRound: 30,
  currentGuess: 1000,
  submittedRound: -1,
  lastSubmittedGuess: null,
  room: null,
  unsubRoom: null,
  timerInterval: null
};

const el = {
  firebaseNotice: document.getElementById('firebase-notice'),
  viewJoin: document.getElementById('view-join'),
  viewLobby: document.getElementById('view-play-lobby'),
  viewQuestion: document.getElementById('view-play-question'),
  viewReveal: document.getElementById('view-play-reveal'),
  viewPodium: document.getElementById('view-play-podium'),

  pinInput: document.getElementById('pin-input'),
  generatedName: document.getElementById('generated-name'),
  btnRerollName: document.getElementById('btn-reroll-name'),
  btnJoin: document.getElementById('btn-join'),
  joinError: document.getElementById('join-error'),

  lobbyPinTag: document.getElementById('lobby-pin-tag'),
  lobbyMyName: document.getElementById('lobby-my-name'),

  playPlayerTag: document.getElementById('play-player-tag'),
  playRoundTag: document.getElementById('play-round-tag'),
  playTimerNumber: document.getElementById('play-timer-number'),
  playTimerFill: document.getElementById('play-timer-fill'),
  playInputArea: document.getElementById('play-input-area'),
  playGuessInput: document.getElementById('play-guess-input'),
  playGuessReadable: document.getElementById('play-guess-readable'),
  playGuessSlider: document.getElementById('play-guess-slider'),
  playSliderTicks: document.getElementById('play-slider-ticks'),
  btnPlaySubmit: document.getElementById('btn-play-submit'),
  playInputError: document.getElementById('play-input-error'),
  playLockedArea: document.getElementById('play-locked-area'),
  playLockedGuess: document.getElementById('play-locked-guess'),

  revealPlayerTag: document.getElementById('reveal-player-tag'),
  revealRoundTag: document.getElementById('reveal-round-tag'),
  playScoreBox: document.getElementById('play-score-box'),
  playRoundPoints: document.getElementById('play-round-points'),
  playRoundTier: document.getElementById('play-round-tier'),
  playMyGuess: document.getElementById('play-my-guess'),
  playActualVal: document.getElementById('play-actual-val'),
  playRankText: document.getElementById('play-rank-text'),
  playTotalText: document.getElementById('play-total-text'),
  playGapText: document.getElementById('play-gap-text'),

  playFinalName: document.getElementById('play-final-name'),
  playFinalRank: document.getElementById('play-final-rank'),
  playFinalScore: document.getElementById('play-final-score'),
  playFinalTitle: document.getElementById('play-final-title'),
  playFinalTop3: document.getElementById('play-final-top3')
};

function showView(name) {
  el.viewJoin.classList.toggle('hidden', name !== 'join');
  el.viewLobby.classList.toggle('hidden', name !== 'lobby');
  el.viewQuestion.classList.toggle('hidden', name !== 'question');
  el.viewReveal.classList.toggle('hidden', name !== 'reveal');
  el.viewPodium.classList.toggle('hidden', name !== 'podium');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function stopTimer() {
  if (state.timerInterval) {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
  }
}

function buildSliderTicks() {
  el.playSliderTicks.innerHTML = '';
  for (const tick of TICK_DEFS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'slider-tick';
    btn.textContent = tick.label;
    btn.addEventListener('click', () => setGuessValue(Math.pow(10, tick.exp), true));
    el.playSliderTicks.appendChild(btn);
  }
}

function updateReadableHint(val) {
  if (Number.isFinite(val) && val >= 10_000) {
    el.playGuessReadable.textContent = formatCompactHu(val);
    el.playGuessReadable.classList.remove('hidden');
  } else {
    el.playGuessReadable.textContent = '';
    el.playGuessReadable.classList.add('hidden');
  }
}

function setGuessValue(val, syncInput = true) {
  const clamped = Math.min(MAX_RATIO, Math.max(1, val));
  state.currentGuess = clamped;
  const logPos = Math.min(9, Math.max(0, Math.log10(clamped)));
  el.playGuessSlider.value = String(logPos);
  updateReadableHint(clamped);
  el.playInputError.classList.add('hidden');
  if (syncInput) {
    el.playGuessInput.value = formatExactRatioHu(clamped);
  }
}

function showJoinError(msg) {
  el.joinError.textContent = msg;
  el.joinError.classList.remove('hidden');
}

function makePlayerId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID().slice(0, 12);
  return 'p_' + Math.random().toString(36).slice(2, 12);
}

function saveSession(pin, playerId, name) {
  try {
    localStorage.setItem(PLAYER_STORAGE_PREFIX + pin, JSON.stringify({ playerId, name }));
  } catch {
    // ignore storage errors
  }
}

function loadSession(pin) {
  try {
    const raw = localStorage.getItem(PLAYER_STORAGE_PREFIX + pin);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function startCountdown(endsAt, secondsPerRound) {
  stopTimer();
  const totalMs = secondsPerRound * 1000;
  const tick = () => {
    const remainingMs = Math.max(0, endsAt - getServerNow());
    const remainingSec = Math.ceil(remainingMs / 1000);
    const pct = Math.min(100, (remainingMs / totalMs) * 100);

    el.playTimerNumber.textContent = `${remainingSec} mp`;
    el.playTimerFill.style.width = `${pct}%`;

    const isDanger = remainingSec <= 3;
    const isWarn = !isDanger && remainingSec <= 6;
    el.playTimerNumber.classList.toggle('danger', isDanger);
    el.playTimerNumber.classList.toggle('warning', isWarn);
    el.playTimerFill.classList.toggle('danger', isDanger);
    el.playTimerFill.classList.toggle('warning', isWarn);

    if (remainingMs <= 0) {
      stopTimer();
      el.btnPlaySubmit.disabled = true;
    }
  };
  tick();
  state.timerInterval = setInterval(tick, 180);
}

function handleRoomUpdate(room) {
  if (!room || !room.meta) {
    stopTimer();
    showJoinError('A szoba bezárult vagy már nem létezik.');
    showView('join');
    return;
  }

  state.room = room;
  const meta = room.meta;
  const players = room.players || {};
  const me = players[state.playerId];

  // Kicked by host
  if (!me) {
    stopTimer();
    if (state.unsubRoom) {
      state.unsubRoom();
      state.unsubRoom = null;
    }
    showJoinError('A játékmester eltávolított a szobából.');
    showView('join');
    return;
  }

  state.playerName = me.name;
  state.totalRounds = Number(meta.totalRounds) || 10;
  state.secondsPerRound = Number(meta.secondsPerRound) || 30;

  if (meta.status === 'lobby') {
    stopTimer();
    state.currentRound = -1;
    state.submittedRound = -1;
    el.lobbyPinTag.textContent = `Szoba: ${state.pin}`;
    el.lobbyMyName.textContent = state.playerName;
    showView('lobby');
    return;
  }

  if (meta.status === 'question') {
    const roundIdx = Number(meta.currentRound);
    const isNewRound = roundIdx !== state.currentRound;
    state.currentRound = roundIdx;

    el.playPlayerTag.textContent = state.playerName;
    el.playRoundTag.textContent = `${roundIdx + 1} / ${state.totalRounds}. kör`;

    const mySavedAnswer = room.answers?.[roundIdx]?.[state.playerId];
    if (mySavedAnswer && Number.isFinite(Number(mySavedAnswer.guess))) {
      state.submittedRound = roundIdx;
      state.lastSubmittedGuess = Number(mySavedAnswer.guess);
    }

    if (state.submittedRound === roundIdx) {
      el.playInputArea.classList.add('hidden');
      el.playLockedArea.classList.remove('hidden');
      el.playLockedGuess.textContent = `${formatCompactHu(state.lastSubmittedGuess)}×`;
    } else {
      el.playInputArea.classList.remove('hidden');
      el.playLockedArea.classList.add('hidden');
      el.btnPlaySubmit.disabled = false;
      if (isNewRound) {
        setGuessValue(1000, true);
      }
    }

    if (meta.endsAt) {
      startCountdown(meta.endsAt, state.secondsPerRound);
    }
    showView('question');
    return;
  }

  if (meta.status === 'reveal') {
    stopTimer();
    const reveal = room.currentReveal || {};
    const totalPlayers = Object.keys(players).length;
    const myRank = Number(me.rank) || 1;
    const myTotal = Number(me.totalScore) || 0;

    el.revealPlayerTag.textContent = state.playerName;
    el.revealRoundTag.textContent = `${(reveal.roundNumber || state.currentRound + 1)} / ${state.totalRounds}. kör`;

    el.playScoreBox.className = `reveal-score-box tier-${me.lastTierColor || 'rose'}`;
    el.playRoundPoints.textContent = `+${formatNumberHu(me.lastPoints || 0)}`;
    el.playRoundTier.textContent = me.lastTierLabel || 'Nem érkezett válasz';
    el.playMyGuess.textContent =
      me.lastGuess !== null && me.lastGuess !== undefined
        ? `${formatCompactHu(me.lastGuess)}×`
        : 'Nem válaszoltál';
    el.playActualVal.textContent = reveal.actual ? `${formatCompactHu(reveal.actual)}×` : '–';

    el.playRankText.textContent = `${myRank}. hely / ${totalPlayers} játékosból`;
    el.playTotalText.textContent = `Összesen: ${formatNumberHu(myTotal)} pont`;

    if (myRank === 1) {
      el.playGapText.textContent = 'Te vezetsz!';
    } else {
      const ahead = Object.values(players)
        .filter((p) => (p.totalScore || 0) > myTotal)
        .sort((a, b) => (a.totalScore || 0) - (b.totalScore || 0))[0];
      if (ahead) {
        const diff = (ahead.totalScore || 0) - myTotal;
        el.playGapText.textContent = `${formatNumberHu(diff)} pontra a(z) ${ahead.rank}. helytől`;
      } else {
        el.playGapText.textContent = '';
      }
    }

    showView('reveal');
    return;
  }

  if (meta.status === 'podium') {
    stopTimer();
    const sorted = Object.values(players).sort((a, b) => (b.totalScore || 0) - (a.totalScore || 0));
    const totalPlayers = sorted.length;
    const myRank = Number(me.rank) || 1;
    const myTotal = Number(me.totalScore) || 0;
    const rankInfo = getFinalRank(myTotal, state.totalRounds * MAX_ROUND_POINTS);

    el.playFinalName.textContent = state.playerName;
    el.playFinalRank.textContent = `${myRank}. helyezés / ${totalPlayers} játékosból`;
    el.playFinalScore.textContent = `${formatNumberHu(myTotal)} pont`;
    el.playFinalTitle.textContent = rankInfo.title;

    el.playFinalTop3.innerHTML = '';
    for (const entry of sorted.slice(0, 3)) {
      const row = document.createElement('div');
      const vRank = Math.min(3, entry.rank || 1);
      row.className = `top3-row rank-${vRank}`;
      const medal = document.createElement('div');
      medal.className = 'rank-medal';
      medal.textContent = `${entry.rank || vRank}`;
      const nameEl = document.createElement('div');
      nameEl.className = 'top3-name';
      nameEl.textContent = entry.name;
      const scoreEl = document.createElement('div');
      scoreEl.className = 'top3-score';
      scoreEl.textContent = `${formatNumberHu(entry.totalScore || 0)} pt`;
      row.append(medal, nameEl, scoreEl);
      el.playFinalTop3.appendChild(row);
    }

    showView('podium');
  }
}

async function handleJoin() {
  if (!isFirebaseConfigured()) {
    el.firebaseNotice.classList.remove('hidden');
    return;
  }
  const pin = el.pinInput.value.replace(/\D/g, '').trim();
  if (pin.length !== 4) {
    showJoinError('Adj meg egy pontosan 4 számjegyű szobakódot!');
    el.pinInput.focus();
    return;
  }

  el.joinError.classList.add('hidden');
  el.btnJoin.disabled = true;

  try {
    initLiveDb();
    const exists = await roomExists(pin);
    if (!exists) {
      showJoinError('Nincs ilyen szoba. Ellenőrizd a kivetítőn látható kódot!');
      return;
    }

    state.pin = pin;
    const saved = loadSession(pin);
    const existingPlayers = await getRoomPlayers(pin);

    if (saved && existingPlayers[saved.playerId]) {
      // Seamless reconnection after refresh
      state.playerId = saved.playerId;
      state.playerName = existingPlayers[saved.playerId].name;
    } else {
      // Ensure unique player name inside room
      const existingNames = Object.values(existingPlayers).map((p) => p.name);
      let finalName = state.playerName;
      if (existingNames.some((n) => n.toLocaleLowerCase('hu') === finalName.toLocaleLowerCase('hu'))) {
        finalName = generatePlayerName(existingNames);
        state.playerName = finalName;
        el.generatedName.textContent = finalName;
      }
      state.playerId = makePlayerId();
      await joinRoom(pin, state.playerId, finalName);
      saveSession(pin, state.playerId, finalName);
    }

    if (state.unsubRoom) state.unsubRoom();
    state.unsubRoom = subscribeRoom(pin, handleRoomUpdate);
  } catch (err) {
    console.error(err);
    showJoinError('Nem sikerült csatlakozni. Próbáld újra!');
  } finally {
    el.btnJoin.disabled = false;
  }
}

async function handleSubmitGuess() {
  if (state.submittedRound === state.currentRound) return;
  const parsed = parseGuessInput(el.playGuessInput.value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    el.playInputError.classList.remove('hidden');
    el.playGuessInput.focus();
    return;
  }

  el.btnPlaySubmit.disabled = true;
  el.playInputError.classList.add('hidden');
  try {
    await submitAnswer(state.pin, state.currentRound, state.playerId, parsed);
    state.submittedRound = state.currentRound;
    state.lastSubmittedGuess = parsed;
    el.playInputArea.classList.add('hidden');
    el.playLockedArea.classList.remove('hidden');
    el.playLockedGuess.textContent = `${formatCompactHu(parsed)}×`;
  } catch (err) {
    console.error(err);
    el.playInputError.textContent = 'Nem sikerült elküldeni a tippet. Próbáld újra!';
    el.playInputError.classList.remove('hidden');
    el.btnPlaySubmit.disabled = false;
  }
}

function wireEvents() {
  el.btnRerollName.addEventListener('click', () => {
    const newName = generatePlayerName([state.playerName]);
    state.playerName = newName;
    el.generatedName.textContent = newName;
  });

  el.pinInput.addEventListener('input', () => {
    el.pinInput.value = el.pinInput.value.replace(/\D/g, '').slice(0, 4);
    el.joinError.classList.add('hidden');
  });

  el.btnJoin.addEventListener('click', handleJoin);

  el.playGuessSlider.addEventListener('input', () => {
    const exp = Number(el.playGuessSlider.value);
    const niceVal = roundToNiceSigFigs(Math.pow(10, exp), 3);
    state.currentGuess = niceVal;
    el.playGuessInput.value = formatExactRatioHu(niceVal);
    updateReadableHint(niceVal);
    el.playInputError.classList.add('hidden');
  });

  el.playGuessInput.addEventListener('input', () => {
    const parsed = parseGuessInput(el.playGuessInput.value);
    if (Number.isFinite(parsed) && parsed > 0) {
      state.currentGuess = parsed;
      const logPos = Math.min(9, Math.max(0, Math.log10(parsed)));
      el.playGuessSlider.value = String(logPos);
      updateReadableHint(parsed);
      el.playInputError.classList.add('hidden');
    } else {
      updateReadableHint(NaN);
    }
  });

  for (const btn of document.querySelectorAll('.btn-nudge')) {
    btn.addEventListener('click', () => {
      const mult = Number(btn.dataset.mult);
      const base = parseGuessInput(el.playGuessInput.value);
      const current = Number.isFinite(base) && base > 0 ? base : state.currentGuess;
      setGuessValue(roundToNiceSigFigs(current * mult, 3), true);
    });
  }

  el.btnPlaySubmit.addEventListener('click', handleSubmitGuess);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (!el.viewJoin.classList.contains('hidden')) {
      e.preventDefault();
      handleJoin();
    } else if (
      !el.viewQuestion.classList.contains('hidden') &&
      !el.playInputArea.classList.contains('hidden') &&
      !el.btnPlaySubmit.disabled
    ) {
      e.preventDefault();
      handleSubmitGuess();
    }
  });
}

function init() {
  buildSliderTicks();
  wireEvents();

  if (!isFirebaseConfigured()) {
    el.firebaseNotice.classList.remove('hidden');
    el.btnJoin.disabled = true;
  }

  state.playerName = generatePlayerName();
  el.generatedName.textContent = state.playerName;

  const params = new URLSearchParams(window.location.search);
  const urlPin = (params.get('pin') || '').replace(/\D/g, '').slice(0, 4);
  if (urlPin) {
    el.pinInput.value = urlPin;
  }
}

init();
