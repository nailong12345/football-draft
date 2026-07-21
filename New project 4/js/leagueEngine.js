import { generateSchedule, validateSchedule } from './scheduleGenerator.js';
import { simulateSimpleMatch } from './simpleMatchEngine.js';
import { createLiveMatch, isLiveMatch, liveMatchResult, simulateToFullTime } from './matchEngine.js';
import { buildPlayerLeaders, buildStandings, createStandings } from './standings.js';

export function createLeague(teams) {
  const schedule = generateSchedule(teams);
  return { season: 1, startDate: '2026-08-09', currentRound: 1, currentDate: schedule[0].date,
    schedule, standings: createStandings(teams), leaders: { all: [], scorers: [], assists: [], ratings: [], cleanSheets: [] },
    roundComplete: false, seasonEnded: false };
}

export function ensureLeague(state) {
  if (!state || state.phase !== 'complete') return null;
  if (!state.league || !Array.isArray(state.league.schedule) || validateSchedule(state.league.schedule, state.teams || []).length) state.league = createLeague(state.teams);
  refreshLeague(state);
  return state.league;
}

export function refreshLeague(state) {
  const league = state.league;
  if (!league) return null;
  league.standings = buildStandings(state.teams, league.schedule);
  league.leaders = buildPlayerLeaders(state.teams, league.schedule);
  state.teams.forEach(team => { team.league = teamSeasonData(team, league.schedule, league.standings); });
  const games = currentRoundMatches(state);
  league.roundComplete = games.length === 4 && games.every(match => match.status === 'completed');
  return league;
}

export function currentRoundMatches(state) { return state.league?.schedule.filter(match => match.round === state.league.currentRound) || []; }
export function findMatch(state, matchId) { return state.league?.schedule.find(match => match.id === matchId); }

export function simulateLeagueMatch(state, matchId, random = Math.random) {
  const match = findMatch(state, matchId);
  if (!match) return { ok: false, message: '未找到比赛。' };
  if (match.status === 'completed') return { ok: false, message: '本场比赛已经结算。', match };
  const home = state.teams.find(team => team.id === match.homeTeamId), away = state.teams.find(team => team.id === match.awayTeamId);
  if (!home || !away || home.lineup?.length !== 11 || away.lineup?.length !== 11) return { ok: false, message: '双方必须拥有合法的 11 人首发。', match };
  const result = simulateSimpleMatch(home, away, random);
  Object.assign(match, result, { status: 'completed', simulated: true });
  refreshLeague(state);
  return { ok: true, match };
}

// Watched matches remain in_progress until the live engine reaches full time.
// This keeps league tables and player totals idempotent while a user pauses or
// refreshes the browser in the middle of a match.
export function startLiveLeagueMatch(state, matchId, seed = null) {
  const match = findMatch(state, matchId);
  if (!match) return { ok: false, message: '未找到比赛。' };
  if (match.status === 'completed') return { ok: false, message: '本场比赛已经结算。', match };
  const home = state.teams.find(team => team.id === match.homeTeamId), away = state.teams.find(team => team.id === match.awayTeamId);
  if (!home || !away || home.lineup?.length !== 11 || away.lineup?.length !== 11) return { ok: false, message: '双方必须拥有合法的 11 人首发。', match };
  if (!isLiveMatch(match.liveState)) match.liveState = createLiveMatch(match, home, away, seed);
  match.status = 'in_progress'; match.simulated = false;
  return { ok: true, match, liveState: match.liveState };
}

export function completeLiveLeagueMatch(state, matchId) {
  const match = findMatch(state, matchId);
  if (!match || match.status === 'completed') return { ok: false, message: match ? '本场比赛已经结算。' : '未找到比赛。', match };
  if (!isLiveMatch(match.liveState) || !match.liveState.isCompleted) return { ok: false, message: '比赛尚未结束。', match };
  const result = liveMatchResult(match.liveState);
  if (!result) return { ok: false, message: '无法读取比赛结果。', match };
  result.injuries.forEach(injury => { const team = state.teams.find(item => item.id === injury.teamId); const player = team?.roster.find(item => item.id === injury.playerId); if (player && injury.days > 0) player.injuryStatus = { daysRemaining: injury.days, recordedAt: match.date, source: 'match' }; });
  Object.assign(match, result, { status: 'completed', simulated: true, statsApplied: true, completedAt: Date.now() });
  // Keep the small live snapshot for the full timeline, but it is no longer a
  // mutable in-progress state and cannot be settled again.
  match.liveState.isPaused = true;
  refreshLeague(state);
  return { ok: true, match };
}

export function fastForwardLiveLeagueMatch(state, matchId) {
  const started = startLiveLeagueMatch(state, matchId);
  if (!started.ok) return started;
  simulateToFullTime(started.liveState);
  return completeLiveLeagueMatch(state, matchId);
}

export function simulateCurrentRound(state, random = Math.random) {
  const outcomes = currentRoundMatches(state).map(match => simulateLeagueMatch(state, match.id, random));
  refreshLeague(state); return outcomes;
}

export function advanceRound(state) {
  const league = state.league;
  if (!league?.roundComplete) return { ok: false, message: '请先完成本轮全部四场比赛。' };
  if (league.currentRound >= 14) { league.seasonEnded = true; return { ok: true, seasonEnded: true }; }
  league.currentRound += 1;
  const next = currentRoundMatches(state); next.forEach(match => { if (match.status === 'scheduled') match.status = 'ready'; });
  league.currentDate = next[0]?.date || league.currentDate;
  league.roundComplete = false;
  return { ok: true, seasonEnded: false };
}

export function teamSeasonData(team, matches, standings) {
  const row = standings.find(item => item.teamId === team.id) || { played: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, recent: [] };
  const games = matches.filter(match => match.status === 'completed' && (match.homeTeamId === team.id || match.awayTeamId === team.id));
  const home = games.filter(match => match.homeTeamId === team.id), away = games.filter(match => match.awayTeamId === team.id);
  const record = list => list.reduce((acc, match) => { const gf = match.homeTeamId === team.id ? match.homeScore : match.awayScore, ga = match.homeTeamId === team.id ? match.awayScore : match.homeScore; acc.played += 1; if (gf > ga) acc.wins += 1; else if (gf === ga) acc.draws += 1; else acc.losses += 1; return acc; }, { played: 0, wins: 0, draws: 0, losses: 0 });
  const resultChars = games.map(match => { const gf = match.homeTeamId === team.id ? match.homeScore : match.awayScore, ga = match.homeTeamId === team.id ? match.awayScore : match.homeScore; return gf > ga ? 'W' : gf === ga ? 'D' : 'L'; });
  let currentWinning = 0, currentUnbeaten = 0, winningStreak = 0, unbeaten = 0;
  for (const result of resultChars) {
    currentWinning = result === 'W' ? currentWinning + 1 : 0;
    currentUnbeaten = result === 'L' ? 0 : currentUnbeaten + 1;
    winningStreak = Math.max(winningStreak, currentWinning);
    unbeaten = Math.max(unbeaten, currentUnbeaten);
  }
  const greatestWin = games.reduce((best, match) => { const gf = match.homeTeamId === team.id ? match.homeScore : match.awayScore, ga = match.homeTeamId === team.id ? match.awayScore : match.homeScore; return gf - ga > best.margin ? { margin: gf - ga, score: `${gf}-${ga}` } : best; }, { margin: -99, score: '-' });
  const greatestLoss = games.reduce((best, match) => { const gf = match.homeTeamId === team.id ? match.homeScore : match.awayScore, ga = match.homeTeamId === team.id ? match.awayScore : match.homeScore; return ga - gf > best.margin ? { margin: ga - gf, score: `${gf}-${ga}` } : best; }, { margin: -99, score: '-' });
  const sum = key => games.reduce((total, match) => total + (match.homeTeamId === team.id ? match.stats?.home?.[key] || 0 : match.stats?.away?.[key] || 0), 0);
  return { ...row, home: record(home), away: record(away), greatestWin: greatestWin.margin > 0 ? greatestWin.score : '-', greatestLoss: greatestLoss.margin > 0 ? greatestLoss.score : '-', winningStreak, unbeatenStreak: unbeaten, currentWinningStreak: currentWinning, currentUnbeatenStreak: currentUnbeaten, recent: row.recent, goalsPerMatch: row.played ? Number((row.goalsFor / row.played).toFixed(2)) : 0, goalsAgainstPerMatch: row.played ? Number((row.goalsAgainst / row.played).toFixed(2)) : 0, possessionPerMatch: row.played ? Number((sum('possession') / row.played).toFixed(1)) : 0, shotsPerMatch: row.played ? Number((sum('shots') / row.played).toFixed(1)) : 0, xGPerMatch: row.played ? Number((sum('xG') / row.played).toFixed(2)) : 0 };
}

export function seasonAwards(state) {
  const league = refreshLeague(state); const champion = league.standings[0];
  return { champion, topScorer: league.leaders.scorers[0] || null, topAssist: league.leaders.assists[0] || null, playerOfSeason: league.leaders.ratings[0] || league.leaders.all.sort((a, b) => b.averageRating - a.averageRating)[0] || null, goalkeeper: league.leaders.cleanSheets[0] || null };
}
