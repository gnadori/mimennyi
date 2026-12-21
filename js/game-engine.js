export const MIN_RATIO = 2;
export const MAX_RATIO = 1_000_000_000;
export const ROUNDS_PER_MATCH = 10;
export const MAX_ROUND_POINTS = 1000;
export const HALF_LIFE_LOG10 = 0.7;
export const EXACT_TOLERANCE = 0.05;

export const DIMENSION_PROMPTS = {
  mass_g: 'Hány jobb oldali adja ki a bal oldali tömegét?',
  volume_l: 'Hány jobb oldali tölti ki a bal oldali térfogatát?',
  time_s: 'Hányszor fér bele a jobb oldali időtartam a bal oldaliba?',
  length_m: 'Hány jobb oldali adja ki a bal oldali méretet/távolságot?',
  area_m2: 'Hány jobb oldali fedi le a bal oldali területét?',
  energy_j: 'Hány jobb oldali adja ki a bal oldali energiáját?',
  count: 'Hányszorosa a bal oldali darabszám/létszám a jobb oldalinak?',
  price_usd: 'Hány jobb oldali árából jönne ki a bal oldali?'
};

const NBSP = '\u00a0';

function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function weightedPick(items, weightFn) {
  if (items.length === 0) return null;
  let total = 0;
  const weights = new Array(items.length);
  for (let i = 0; i < items.length; i++) {
    const w = Math.max(0.0001, weightFn(items[i]));
    weights[i] = w;
    total += w;
  }
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function countSharedTags(a, b) {
  if (!Array.isArray(a.tags) || !Array.isArray(b.tags)) return 0;
  const setA = new Set(a.tags);
  let shared = 0;
  for (const tag of b.tags) {
    if (setA.has(tag)) shared++;
  }
  return shared;
}

export function getBucketForRatio(ratio) {
  if (ratio < 100) return 'easy';
  if (ratio < 100_000) return 'medium';
  return 'grand';
}

export function getValidPairsForDimension(data, dimKey) {
  const dimension = data.dimensions?.[dimKey];
  if (!dimension) return [];

  const candidates = data.items.filter(
    (item) => item.values && item.values[dimKey] && item.values[dimKey].value > 0
  );

  const pairs = [];
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i];
      const b = candidates[j];
      const va = a.values[dimKey].value;
      const vb = b.values[dimKey].value;
      if (va === vb) continue;

      const target = va > vb ? a : b;
      const unit = va > vb ? b : a;
      const targetEntry = target.values[dimKey];
      const unitEntry = unit.values[dimKey];
      const actual = targetEntry.value / unitEntry.value;

      if (actual < MIN_RATIO || actual > MAX_RATIO) continue;

      const sharedTags = countSharedTags(target, unit);
      pairs.push({
        dimKey,
        dimension,
        prompt: DIMENSION_PROMPTS[dimKey] || 'Hányszorosa a bal oldali a jobb oldalinak?',
        target,
        unit,
        targetValue: targetEntry.value,
        unitValue: unitEntry.value,
        targetNote: targetEntry.note || null,
        unitNote: unitEntry.note || null,
        actual,
        bucket: getBucketForRatio(actual),
        sharedTags,
        weight: sharedTags === 0 ? 2.5 : 1.0,
        pairKey: `${dimKey}:${target.id}:${unit.id}`
      });
    }
  }
  return pairs;
}

function buildMixedDimensionSequence(dimKeys, rounds) {
  if (dimKeys.length === 0) return [];
  const base = [];
  while (base.length < rounds) {
    const chunk = shuffle(dimKeys);
    for (const key of chunk) {
      if (base.length < rounds) base.push(key);
    }
  }

  // Ensure no two consecutive rounds share the same dimension
  for (let attempt = 0; attempt < 40; attempt++) {
    const candidate = shuffle(base);
    let ok = true;
    for (let i = 1; i < candidate.length; i++) {
      if (candidate[i] === candidate[i - 1]) {
        ok = false;
        break;
      }
    }
    if (ok) return candidate;
  }

  // Greedy repair fallback
  const result = base.slice();
  for (let i = 1; i < result.length; i++) {
    if (result[i] === result[i - 1]) {
      const swapIdx = result.findIndex(
        (k, idx) => idx > i && k !== result[i - 1] && (idx + 1 >= result.length || result[idx + 1] !== result[i])
      );
      if (swapIdx !== -1) {
        [result[i], result[swapIdx]] = [result[swapIdx], result[i]];
      }
    }
  }
  return result;
}

function buildDifficultySequence(rounds) {
  if (rounds === 10) {
    return shuffle([
      'easy', 'easy', 'easy',
      'medium', 'medium', 'medium', 'medium',
      'grand', 'grand', 'grand'
    ]);
  }
  const buckets = [];
  const easyCount = Math.round(rounds * 0.3);
  const grandCount = Math.round(rounds * 0.3);
  const medCount = Math.max(0, rounds - easyCount - grandCount);
  for (let i = 0; i < easyCount; i++) buckets.push('easy');
  for (let i = 0; i < medCount; i++) buckets.push('medium');
  for (let i = 0; i < grandCount; i++) buckets.push('grand');
  return shuffle(buckets);
}

export function generateMatch(data, options = {}) {
  const rounds = options.rounds ?? ROUNDS_PER_MATCH;
  const dimensionFilter = options.dimensionFilter ?? 'all';
  const allDimKeys = Object.keys(data.dimensions || {});

  const pairsByDim = new Map();
  for (const dimKey of allDimKeys) {
    pairsByDim.set(dimKey, getValidPairsForDimension(data, dimKey));
  }

  const usableDimKeys = allDimKeys.filter((k) => pairsByDim.get(k).length > 0);
  const dimSequence =
    dimensionFilter !== 'all' && pairsByDim.has(dimensionFilter) && pairsByDim.get(dimensionFilter).length > 0
      ? Array(rounds).fill(dimensionFilter)
      : buildMixedDimensionSequence(usableDimKeys, rounds);

  const bucketSequence = buildDifficultySequence(rounds);
  const usedPairs = new Set();
  const itemUseCount = new Map();
  let lastItems = new Set();

  const match = [];

  for (let i = 0; i < rounds; i++) {
    const dimKey = dimSequence[i];
    const targetBucket = bucketSequence[i];
    const allDimPairs = pairsByDim.get(dimKey) || [];
    const unusedPairs = allDimPairs.filter((p) => !usedPairs.has(p.pairKey));
    const pool = unusedPairs.length > 0 ? unusedPairs : allDimPairs;

    const bucketPool = pool.filter((p) => p.bucket === targetBucket);
    const activePool = bucketPool.length > 0 ? bucketPool : pool;

    const picked = weightedPick(activePool, (p) => {
      let w = p.weight;
      // Strongly discourage immediately repeating either item from the previous round
      if (lastItems.has(p.target.id) || lastItems.has(p.unit.id)) {
        w *= 0.08;
      }
      // Prefer items that haven't been seen yet in this match
      const tCount = itemUseCount.get(p.target.id) || 0;
      const uCount = itemUseCount.get(p.unit.id) || 0;
      w *= 1 / (1 + tCount * 2 + uCount * 2);
      return w;
    });

    if (!picked) continue;

    usedPairs.add(picked.pairKey);
    itemUseCount.set(picked.target.id, (itemUseCount.get(picked.target.id) || 0) + 1);
    itemUseCount.set(picked.unit.id, (itemUseCount.get(picked.unit.id) || 0) + 1);
    lastItems = new Set([picked.target.id, picked.unit.id]);

    match.push({
      roundNumber: i + 1,
      ...picked
    });
  }

  return match;
}

export function calculateScore(guess, actual) {
  if (!Number.isFinite(guess) || guess <= 0 || !Number.isFinite(actual) || actual <= 0) {
    return {
      points: 0,
      logError: Infinity,
      ratio: 0,
      factor: Infinity,
      direction: 'invalid',
      tierLabel: 'Érvénytelen tipp',
      tierColor: 'rose',
      emoji: '⚫'
    };
  }

  const ratio = guess / actual;
  const logError = Math.abs(Math.log10(ratio));
  const relDiff = Math.abs(ratio - 1);
  const isExact = relDiff <= EXACT_TOLERANCE;

  const points = isExact
    ? MAX_ROUND_POINTS
    : Math.round(MAX_ROUND_POINTS * Math.pow(2, -Math.pow(logError / HALF_LIFE_LOG10, 2)));

  const factor = ratio >= 1 ? ratio : 1 / ratio;
  const direction = isExact ? 'exact' : ratio > 1 ? 'high' : 'low';

  let tierLabel = 'Teljesen más dimenzió!';
  let tierColor = 'rose';
  let emoji = '⚫';

  if (points >= 950) {
    tierLabel = 'Telitalálat!';
    tierColor = 'emerald';
    emoji = '🎯';
  } else if (points >= 850) {
    tierLabel = 'Zseniális becslés!';
    tierColor = 'emerald';
    emoji = '🟢';
  } else if (points >= 650) {
    tierLabel = 'Nagyon jó irány!';
    tierColor = 'teal';
    emoji = '🟢';
  } else if (points >= 400) {
    tierLabel = 'Egész közel!';
    tierColor = 'amber';
    emoji = '🟡';
  } else if (points >= 150) {
    tierLabel = 'Megvan a nagyságrend!';
    tierColor = 'orange';
    emoji = '🟠';
  } else if (points >= 1) {
    tierLabel = 'Messze jártál...';
    tierColor = 'rose';
    emoji = '🔴';
  }

  return {
    points,
    logError,
    ratio,
    factor,
    direction,
    tierLabel,
    tierColor,
    emoji
  };
}

function addSpaces(intStr) {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

export function formatDecimalHu(n, maxDecimals = 1) {
  const factor = Math.pow(10, maxDecimals);
  const rounded = Math.round(n * factor) / factor;
  let str = rounded.toFixed(maxDecimals);
  if (maxDecimals > 0) {
    str = str.replace(/\.?0+$/, '');
  }
  const parts = str.split('.');
  const intPart = addSpaces(parts[0]);
  return parts.length > 1 ? `${intPart},${parts[1]}` : intPart;
}

export function formatNumberHu(n) {
  if (!Number.isFinite(n)) return '–';
  if (n === 0) return '0';
  const abs = Math.abs(n);
  if (abs < 1) return formatDecimalHu(n, 2);
  if (abs < 10) return formatDecimalHu(n, 2);
  if (abs < 100) return formatDecimalHu(n, 1);
  if (abs < 1_000_000) return addSpaces(String(Math.round(n)));
  return formatCompactHu(n);
}

export function formatExactRatioHu(n) {
  if (!Number.isFinite(n)) return '–';
  const abs = Math.abs(n);
  if (abs < 10) return formatDecimalHu(n, 2);
  if (abs < 100) return formatDecimalHu(n, 1);
  return addSpaces(String(Math.round(n)));
}

export function formatCompactHu(n) {
  if (!Number.isFinite(n)) return '–';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs < 10) return `${sign}${formatDecimalHu(abs, abs < 1 ? 2 : 1)}`;
  if (abs < 10_000) return `${sign}${addSpaces(String(Math.round(abs)))}`;
  if (abs < 1_000_000) {
    const val = abs / 1_000;
    return `${sign}${formatDecimalHu(val, val < 100 ? 1 : 0)}${NBSP}ezer`;
  }
  if (abs < 1_000_000_000) {
    const val = abs / 1_000_000;
    return `${sign}${formatDecimalHu(val, val < 100 ? 2 : 0)}${NBSP}millió`;
  }
  const val = abs / 1_000_000_000;
  return `${sign}${formatDecimalHu(val, 2)}${NBSP}milliárd`;
}

export function roundToNiceSigFigs(value, sigFigs = 3) {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const clamped = Math.min(MAX_RATIO, Math.max(1, value));
  if (clamped < 10) {
    return Math.round(clamped * 10) / 10;
  }
  const digits = Math.floor(Math.log10(clamped)) + 1;
  const effectiveSig = clamped < 100 ? 2 : sigFigs;
  const scale = Math.pow(10, Math.max(0, digits - effectiveSig));
  return Math.min(MAX_RATIO, Math.max(1, Math.round(clamped / scale) * scale));
}

export function formatDimensionValue(val, dimKey) {
  if (!Number.isFinite(val)) return '–';
  switch (dimKey) {
    case 'mass_g':
      if (val < 1) return `${formatDecimalHu(val * 1000, 1)}${NBSP}mg`;
      if (val < 1_000) return `${formatDecimalHu(val, 1)}${NBSP}g`;
      if (val < 1_000_000) return `${formatDecimalHu(val / 1_000, 1)}${NBSP}kg`;
      if (val < 1_000_000_000) return `${formatDecimalHu(val / 1_000_000, 1)}${NBSP}t`;
      return `${formatExactRatioHu(val / 1_000_000)}${NBSP}t`;

    case 'volume_l':
      if (val < 1) return `${formatDecimalHu(val * 1000, 1)}${NBSP}ml`;
      if (val < 1_000) return `${formatDecimalHu(val, 1)}${NBSP}l`;
      if (val < 1_000_000_000) return `${formatExactRatioHu(val / 1_000)}${NBSP}m³`;
      return `${formatDecimalHu(val / 1_000_000_000_000, 2)}${NBSP}km³`;

    case 'time_s':
      if (val < 1) return `${formatDecimalHu(val, 2)}${NBSP}mp`;
      if (val < 60) return `${formatDecimalHu(val, 1)}${NBSP}mp`;
      if (val < 3_600) return `${formatDecimalHu(val / 60, 1)}${NBSP}perc`;
      if (val < 86_400) return `${formatDecimalHu(val / 3_600, 1)}${NBSP}óra`;
      if (val < 31_557_600) return `${formatDecimalHu(val / 86_400, 1)}${NBSP}nap`;
      return `${formatDecimalHu(val / 31_557_600, val / 31_557_600 < 100 ? 1 : 0)}${NBSP}év`;

    case 'length_m':
      if (val < 0.01) return `${formatDecimalHu(val * 1000, 1)}${NBSP}mm`;
      if (val < 1) return `${formatDecimalHu(val * 100, 1)}${NBSP}cm`;
      if (val < 1_000) return `${formatDecimalHu(val, 1)}${NBSP}m`;
      return `${formatExactRatioHu(val / 1_000)}${NBSP}km`;

    case 'area_m2':
      if (val < 1) return `${formatDecimalHu(val * 10_000, 0)}${NBSP}cm²`;
      if (val < 10_000) return `${formatDecimalHu(val, 1)}${NBSP}m²`;
      if (val < 1_000_000) return `${formatDecimalHu(val / 10_000, 1)}${NBSP}ha`;
      return `${formatExactRatioHu(val / 1_000_000)}${NBSP}km²`;

    case 'energy_j':
      if (val < 1_000) return `${formatDecimalHu(val, 0)}${NBSP}J`;
      if (val < 1_000_000) return `${formatDecimalHu(val / 1_000, 1)}${NBSP}kJ`;
      if (val < 1_000_000_000) return `${formatDecimalHu(val / 1_000_000, 2)}${NBSP}MJ`;
      if (val < 1_000_000_000_000) return `${formatDecimalHu(val / 1_000_000_000, 1)}${NBSP}GJ`;
      return `${formatDecimalHu(val / 1_000_000_000_000, 1)}${NBSP}TJ`;

    case 'count':
      if (val >= 1_000_000) return `${formatCompactHu(val)}${NBSP}db`;
      return `${addSpaces(String(Math.round(val)))}${NBSP}db`;

    case 'price_usd':
      if (val >= 1_000_000) return `${formatCompactHu(val)}${NBSP}USD`;
      return `${formatDecimalHu(val, val < 10 ? 2 : 0)}${NBSP}USD`;

    default:
      return formatNumberHu(val);
  }
}

export function parseGuessInput(raw) {
  if (typeof raw !== 'string') return NaN;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[\s\u00a0]+/g, '')
    .replace(/,/g, '.');

  if (!cleaned) return NaN;

  const suffixMap = [
    ['milliárd', 1_000_000_000],
    ['milliard', 1_000_000_000],
    ['mrd', 1_000_000_000],
    ['millió', 1_000_000],
    ['millio', 1_000_000],
    ['ezer', 1_000],
    ['m', 1_000_000],
    ['k', 1_000],
    ['e', 1_000]
  ];

  for (const [suffix, multiplier] of suffixMap) {
    if (cleaned.endsWith(suffix)) {
      const numPart = cleaned.slice(0, -suffix.length);
      if (!numPart || !/^\d+(\.\d+)?$/.test(numPart)) continue;
      const val = Number(numPart) * multiplier;
      return Number.isFinite(val) && val > 0 ? val : NaN;
    }
  }

  const direct = Number(cleaned);
  return Number.isFinite(direct) && direct > 0 ? direct : NaN;
}

export function getFinalRank(totalScore, maxScore = ROUNDS_PER_MATCH * MAX_ROUND_POINTS) {
  const pct = totalScore / maxScore;
  if (pct >= 0.9) {
    return {
      emoji: '🏆',
      title: 'Fermi Nagymester',
      desc: 'Elképesztő nagyságrend-érzéked van — szinte élő logarléc vagy!'
    };
  }
  if (pct >= 0.78) {
    return {
      emoji: '🧠',
      title: 'Nagyságrend-zseni',
      desc: 'Lenyűgöző pontosság! A legtöbb kérdést könnyedén eltaláltad.'
    };
  }
  if (pct >= 0.62) {
    return {
      emoji: '🎯',
      title: 'Szemmérték-bajnok',
      desc: 'Remek arányérzék — csak a legnagyobb ugrások fogtak ki rajtad.'
    };
  }
  if (pct >= 0.45) {
    return {
      emoji: '🧭',
      title: 'Jó úton jársz',
      desc: 'Többnyire elkapod a nagyságrendet, egy kis gyakorlással még jobb leszel!'
    };
  }
  return {
    emoji: '🌱',
    title: 'Kísérletező becslő',
    desc: 'Az arányok néha nagyon megtévesztőek — indíts egy új kört és nézd meg, mennyit fejlődsz!'
  };
}
