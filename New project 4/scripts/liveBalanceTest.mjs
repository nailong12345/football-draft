import { readFile } from 'node:fs/promises';
import { newGame, available, canDraftPlayer } from '../js/gameState.js';
import { pickForPlayer } from '../js/draftEngine.js';
import { resolveAiTurns } from '../js/aiDraft.js';
import { byOverall } from '../js/utils.js';
import { createLiveMatch, liveMatchResult, simulateToFullTime } from '../js/matchEngine.js';
import { simulateSimpleMatch } from '../js/simpleMatchEngine.js';

globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const [players, teams] = await Promise.all([readFile(new URL('../data/players.json', import.meta.url), 'utf8').then(JSON.parse), readFile(new URL('../data/teams.json', import.meta.url), 'utf8').then(JSON.parse)]);
const state = newGame(teams, players, teams[0].id); resolveAiTurns(state);
while (state.phase === 'draft') { const choice = available(state).filter(player => canDraftPlayer(state.teams[0], player)).sort(byOverall)[0]; pickForPlayer(state, choice.id); }
let quickSeed = 20260721; const quickRandom = () => { quickSeed = (quickSeed * 1664525 + 1013904223) >>> 0; return quickSeed / 4294967296; };
const total = 1000, summary = { homeWins: 0, draws: 0, awayWins: 0, goals: 0, homeGoals: 0, awayGoals: 0, shots: 0, onTarget: 0, xG: 0, nilNil: 0, fivePlus: 0, maxScore: '0-0', yellow: 0, red: 0, substitutions: 0, injuries: 0, stoppage: 0, strongerWins: 0, quickGoals: 0, quickDraws: 0 };
for (let index = 0; index < total; index += 1) {
  const home = state.teams[index % 8], away = state.teams[(index * 5 + 3) % 8]; const live = createLiveMatch({ id: `balance-live-${index}` }, home, away, 60000 + index); simulateToFullTime(live); const result = liveMatchResult(live), goals = result.homeScore + result.awayScore;
  summary.homeWins += result.homeScore > result.awayScore; summary.draws += result.homeScore === result.awayScore; summary.awayWins += result.homeScore < result.awayScore; summary.goals += goals; summary.homeGoals += result.homeScore; summary.awayGoals += result.awayScore; summary.shots += result.stats.home.shots + result.stats.away.shots; summary.onTarget += result.stats.home.shotsOnTarget + result.stats.away.shotsOnTarget; summary.xG += result.stats.home.xG + result.stats.away.xG; summary.nilNil += result.homeScore === 0 && result.awayScore === 0; summary.fivePlus += goals >= 5; summary.yellow += result.stats.home.yellowCards + result.stats.away.yellowCards; summary.red += result.stats.home.redCards + result.stats.away.redCards; summary.substitutions += result.substitutions.length; summary.injuries += result.injuries.length; summary.stoppage += result.liveSummary.stoppage.first + result.liveSummary.stoppage.second;
  const homeStrong = (home.ratings?.overall || 0) >= (away.ratings?.overall || 0); summary.strongerWins += homeStrong ? result.homeScore >= result.awayScore : result.awayScore >= result.homeScore;
  const fast = simulateSimpleMatch(home, away, quickRandom); summary.quickGoals += fast.homeScore + fast.awayScore; summary.quickDraws += fast.homeScore === fast.awayScore;
  if (goals > summary.maxScore.split('-').reduce((sum, value) => sum + Number(value), 0)) summary.maxScore = `${result.homeScore}-${result.awayScore}`;
}
const percent = value => `${(value / total * 100).toFixed(1)}%`, average = value => (value / total).toFixed(2);
console.log(JSON.stringify({ matches: total, homeWinRate: percent(summary.homeWins), drawRate: percent(summary.draws), awayWinRate: percent(summary.awayWins), averageGoals: average(summary.goals), averageHomeGoals: average(summary.homeGoals), averageAwayGoals: average(summary.awayGoals), averageShots: average(summary.shots), averageOnTarget: average(summary.onTarget), averageXG: average(summary.xG), nilNilRate: percent(summary.nilNil), fivePlusRate: percent(summary.fivePlus), maxScore: summary.maxScore, yellowCardsPerMatch: average(summary.yellow), redCardRate: average(summary.red), substitutionsPerMatch: average(summary.substitutions), injuryRate: average(summary.injuries), averageStoppage: average(summary.stoppage), strongerSideNonLossRate: percent(summary.strongerWins), quickAverageGoals: average(summary.quickGoals), quickDrawRate: percent(summary.quickDraws), goalDifferenceVsQuick: (summary.goals / total - summary.quickGoals / total).toFixed(2) }, null, 2));
