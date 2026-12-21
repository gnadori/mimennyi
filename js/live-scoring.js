import { calculateScore } from './game-engine.js?v=2';

export function scoreRoundForRoom(playersMap, answersMap, actual) {
  const players = playersMap || {};
  const answers = answersMap || {};
  const updatedPlayers = {};
  const guessDistribution = [];

  for (const [playerId, player] of Object.entries(players)) {
    const answer = answers[playerId];
    const hasGuess =
      answer && Number.isFinite(Number(answer.guess)) && Number(answer.guess) > 0;

    let points = 0;
    let lastGuess = null;
    let lastLogError = null;
    let lastFactor = null;
    let lastDirection = 'none';
    let lastTierLabel = 'Nem érkezett válasz';
    let lastTierColor = 'rose';

    if (hasGuess) {
      const guessVal = Number(answer.guess);
      const res = calculateScore(guessVal, actual);
      points = res.points;
      lastGuess = guessVal;
      lastLogError = Number.isFinite(res.logError) ? res.logError : 3;
      lastFactor = Number.isFinite(res.factor) ? res.factor : null;
      lastDirection = res.direction;
      lastTierLabel = res.tierLabel;
      lastTierColor = res.tierColor;
      guessDistribution.push(guessVal);
    }

    const prevTotal = Number(player.totalScore) || 0;
    const prevAnswered = Number(player.answeredRounds) || 0;
    const prevSumLogError = Number(player.sumLogError) || 0;

    updatedPlayers[playerId] = {
      name: player.name,
      joinedAt: Number(player.joinedAt) || 0,
      totalScore: prevTotal + points,
      answeredRounds: prevAnswered + (hasGuess ? 1 : 0),
      sumLogError: prevSumLogError + (hasGuess ? lastLogError : 0),
      lastPoints: points,
      lastGuess,
      lastLogError,
      lastFactor,
      lastDirection,
      lastTierLabel,
      lastTierColor,
      rank: 1
    };
  }

  // Sort: totalScore DESC -> lower avg logError -> earlier joinedAt
  const sortedEntries = Object.entries(updatedPlayers).sort(([, a], [, b]) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    const avgA = a.answeredRounds > 0 ? a.sumLogError / a.answeredRounds : Infinity;
    const avgB = b.answeredRounds > 0 ? b.sumLogError / b.answeredRounds : Infinity;
    if (avgA !== avgB) return avgA - avgB;
    return a.joinedAt - b.joinedAt;
  });

  // Assign standard competition ranks (ties share the same rank: 1, 1, 3, ...)
  for (let i = 0; i < sortedEntries.length; i++) {
    const [, p] = sortedEntries[i];
    if (i > 0 && p.totalScore === sortedEntries[i - 1][1].totalScore) {
      p.rank = sortedEntries[i - 1][1].rank;
    } else {
      p.rank = i + 1;
    }
  }

  const leaderboard = sortedEntries.map(([id, p]) => ({
    id,
    name: p.name,
    rank: p.rank,
    totalScore: p.totalScore,
    lastPoints: p.lastPoints,
    lastGuess: p.lastGuess,
    lastTierLabel: p.lastTierLabel,
    lastTierColor: p.lastTierColor,
    lastFactor: p.lastFactor,
    lastDirection: p.lastDirection,
    answeredRounds: p.answeredRounds,
    avgLogError: p.answeredRounds > 0 ? p.sumLogError / p.answeredRounds : null
  }));

  const top3 = leaderboard.slice(0, 3);

  const responders = leaderboard.filter((p) => p.lastGuess !== null && p.lastPoints > 0);
  responders.sort((a, b) => {
    if (b.lastPoints !== a.lastPoints) return b.lastPoints - a.lastPoints;
    return (a.lastFactor ?? Infinity) - (b.lastFactor ?? Infinity);
  });
  const roundBestPlayer = responders.length > 0 ? responders[0] : null;

  return {
    updatedPlayers,
    leaderboard,
    top3,
    roundBestPlayer,
    guessDistribution
  };
}
