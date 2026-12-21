import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js';
import {
  get,
  getDatabase,
  onValue,
  ref,
  remove,
  set,
  update
} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js';
import { firebaseConfig, isFirebaseConfigured } from './firebase-config.js';

export { isFirebaseConfigured };

let dbInstance = null;
let serverTimeOffset = 0;

export function initLiveDb() {
  if (!isFirebaseConfigured()) {
    throw new Error('Firebase nincs konfigurálva (js/firebase-config.js).');
  }
  if (!dbInstance) {
    const app = initializeApp(firebaseConfig);
    dbInstance = getDatabase(app);

    const offsetRef = ref(dbInstance, '.info/serverTimeOffset');
    onValue(offsetRef, (snap) => {
      serverTimeOffset = Number(snap.val()) || 0;
    });
  }
  return dbInstance;
}

export function getServerNow() {
  return Date.now() + serverTimeOffset;
}

export async function roomExists(pin) {
  const db = initLiveDb();
  const snap = await get(ref(db, `rooms/${pin}/meta`));
  return snap.exists();
}

export async function createRoom(pin, meta) {
  const db = initLiveDb();
  const exists = await roomExists(pin);
  if (exists) {
    return false;
  }
  await set(ref(db, `rooms/${pin}`), {
    meta: {
      ...meta,
      createdAt: getServerNow()
    }
  });
  return true;
}

export async function getRoomPlayers(pin) {
  const db = initLiveDb();
  const snap = await get(ref(db, `rooms/${pin}/players`));
  return snap.exists() ? snap.val() : {};
}

export async function joinRoom(pin, playerId, name) {
  const db = initLiveDb();
  const playerData = {
    name,
    joinedAt: getServerNow(),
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
  await set(ref(db, `rooms/${pin}/players/${playerId}`), playerData);
  return playerData;
}

export async function kickPlayer(pin, playerId) {
  const db = initLiveDb();
  await remove(ref(db, `rooms/${pin}/players/${playerId}`));
}

export async function publishQuestion(pin, roundIndex, questionPayload, endsAt) {
  const db = initLiveDb();
  const updates = {
    [`rooms/${pin}/meta/status`]: 'question',
    [`rooms/${pin}/meta/currentRound`]: roundIndex,
    [`rooms/${pin}/meta/endsAt`]: endsAt,
    [`rooms/${pin}/currentQuestion`]: questionPayload,
    [`rooms/${pin}/currentReveal`]: null,
    [`rooms/${pin}/answers/${roundIndex}`]: null
  };
  await update(ref(db), updates);
}

export async function submitAnswer(pin, roundIndex, playerId, guess) {
  const db = initLiveDb();
  await set(ref(db, `rooms/${pin}/answers/${roundIndex}/${playerId}`), {
    guess: Number(guess),
    submittedAt: getServerNow()
  });
}

export async function getRoundAnswers(pin, roundIndex) {
  const db = initLiveDb();
  const snap = await get(ref(db, `rooms/${pin}/answers/${roundIndex}`));
  return snap.exists() ? snap.val() : {};
}

export async function publishReveal(pin, revealPayload, updatedPlayersMap) {
  const db = initLiveDb();
  const updates = {
    [`rooms/${pin}/meta/status`]: 'reveal',
    [`rooms/${pin}/meta/endsAt`]: null,
    [`rooms/${pin}/currentReveal`]: revealPayload
  };
  for (const [playerId, playerObj] of Object.entries(updatedPlayersMap)) {
    updates[`rooms/${pin}/players/${playerId}`] = playerObj;
  }
  await update(ref(db), updates);
}

export async function publishPodium(pin) {
  const db = initLiveDb();
  await update(ref(db), {
    [`rooms/${pin}/meta/status`]: 'podium',
    [`rooms/${pin}/meta/endsAt`]: null
  });
}

export async function resetRoomForNewMatch(pin, newMeta, resetPlayersMap) {
  const db = initLiveDb();
  const updates = {
    [`rooms/${pin}/meta`]: {
      ...newMeta,
      status: 'lobby',
      currentRound: -1,
      endsAt: null
    },
    [`rooms/${pin}/currentQuestion`]: null,
    [`rooms/${pin}/currentReveal`]: null,
    [`rooms/${pin}/answers`]: null,
    [`rooms/${pin}/players`]: resetPlayersMap
  };
  await update(ref(db), updates);
}

export function subscribeRoom(pin, callback) {
  const db = initLiveDb();
  const roomRef = ref(db, `rooms/${pin}`);
  return onValue(roomRef, (snap) => {
    callback(snap.exists() ? snap.val() : null);
  });
}

export function subscribeRoundAnswers(pin, roundIndex, callback) {
  const db = initLiveDb();
  const answersRef = ref(db, `rooms/${pin}/answers/${roundIndex}`);
  return onValue(answersRef, (snap) => {
    callback(snap.exists() ? snap.val() : {});
  });
}
