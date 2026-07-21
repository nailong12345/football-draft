import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const memory = new Map();
globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: key => memory.delete(key) };
const [players, teams] = await Promise.all([readFile(new URL('../data/players.json', import.meta.url), 'utf8').then(JSON.parse), readFile(new URL('../data/teams.json', import.meta.url), 'utf8').then(JSON.parse)]);
const game = await import('../js/gameState.js');
const draft = await import('../js/draftEngine.js');
const ai = await import('../js/aiDraft.js');
const { byOverall } = await import('../js/utils.js');
const scheduleApi = await import('../js/scheduleGenerator.js');
const matchApi = await import('../js/simpleMatchEngine.js');
const leagueApi = await import('../js/leagueEngine.js');
let seed = 918273;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const state = game.newGame(teams, players, teams[0].id);
ai.resolveAiTurns(state);
while (state.phase === 'draft') { const candidate = game.available(state).filter(player => game.canDraftPlayer(state.teams[0], player)).sort(byOverall)[0]; assert.ok(candidate); assert.equal(draft.pickForPlayer(state, candidate.id), true); }
assert.equal(state.version, 6);
assert.equal(scheduleApi.validateSchedule(state.league.schedule, state.teams).length, 0, '圆桌赛程必须完整合法');
assert.equal(state.league.schedule.length, 56);
for (let round = 1; round <= 14; round += 1) assert.equal(state.league.schedule.filter(match => match.round === round).length, 4);
state.teams.forEach(team => { const games = state.league.schedule.filter(match => match.homeTeamId === team.id || match.awayTeamId === team.id); assert.equal(games.length, 14); assert.equal(state.league.schedule.filter(match => match.homeTeamId === team.id).length, 7); assert.equal(state.league.schedule.filter(match => match.awayTeamId === team.id).length, 7); });
const sample = matchApi.simulateSimpleMatch(state.teams[0], state.teams[1], random);
assert.ok(Number.isInteger(sample.homeScore) && sample.homeScore >= 0 && Number.isInteger(sample.awayScore) && sample.awayScore >= 0);
assert.ok(sample.stats.home.shotsOnTarget <= sample.stats.home.shots && sample.stats.away.shotsOnTarget <= sample.stats.away.shots);
assert.equal(sample.stats.home.possession + sample.stats.away.possession, 100);
assert.ok(sample.homeScore <= sample.stats.home.shotsOnTarget && sample.awayScore <= sample.stats.away.shotsOnTarget);
assert.ok(sample.events.every(event => state.teams.find(team => team.id === event.teamId).lineup.some(entry => entry.playerId === event.scorerId)));
for (let round = 1; round <= 14; round += 1) {
  const results = leagueApi.simulateCurrentRound(state, random); assert.equal(results.filter(result => result.ok).length, 4);
  const same = leagueApi.simulateLeagueMatch(state, state.league.schedule.find(match => match.round === round).id, random); assert.equal(same.ok, false, '已完成比赛不得再次结算');
  assert.ok(state.league.standings.every(row => row.played === round), '每轮后积分榜场次应同步');
  assert.ok(state.league.standings.every(row => row.played === row.wins + row.draws + row.losses));
  const advanced = leagueApi.advanceRound(state); assert.equal(advanced.ok, true); if (round === 14) assert.equal(advanced.seasonEnded, true);
}
assert.equal(state.league.seasonEnded, true);
assert.equal(state.league.schedule.filter(match => match.status === 'completed').length, 56);
const gf = state.league.standings.reduce((sum, row) => sum + row.goalsFor, 0), ga = state.league.standings.reduce((sum, row) => sum + row.goalsAgainst, 0);
assert.equal(gf, ga, '全联赛进球与失球总量必须一致');
const eventGoals = state.league.schedule.flatMap(match => match.events).length;
assert.equal(state.league.leaders.all.reduce((sum, row) => sum + row.goals, 0), eventGoals, '射手榜必须与比赛事件一致');
assert.equal(state.league.leaders.all.reduce((sum, row) => sum + row.assists, 0), state.league.schedule.flatMap(match => match.events).filter(event => event.assistId).length, '助攻榜必须与比赛事件一致');
assert.ok(state.league.leaders.all.every(row => row.averageRating === Number((row.ratingTotal / row.appearances).toFixed(2))));
game.save(state); const loaded = game.load(); assert.equal(loaded.league.schedule.filter(match => match.status === 'completed').length, 56, '刷新存档不得重复结算');
const legacy = JSON.parse(JSON.stringify(state)); legacy.version = 3; delete legacy.league; memory.set(game.SAVE_KEY, JSON.stringify(legacy)); const migrated = game.load(); assert.equal(migrated.version, 6); assert.equal(migrated.league.schedule.length, 56, '旧存档缺少联赛字段时应生成赛程');
function powerTeam(source, value) { const team = structuredClone(source); team.roster.forEach(player => ['overall','pace','shooting','passing','dribbling','defending','physical','stamina','creativity','offBall','defensiveAwareness','leadership','consistency','bigGame'].forEach(key => { player[key] = value; })); return team; }
const strong = powerTeam(state.teams[0], 95), weak = powerTeam(state.teams[1], 55); let strongWins = 0, weakWins = 0, goals = 0, draws = 0, fivePlus = 0, red = 0, yellow = 0;
for (let index = 0; index < 700; index += 1) { const result = matchApi.simulateSimpleMatch(strong, weak, random); strongWins += result.homeScore > result.awayScore ? 1 : 0; weakWins += result.awayScore > result.homeScore ? 1 : 0; draws += result.homeScore === result.awayScore ? 1 : 0; goals += result.homeScore + result.awayScore; fivePlus += result.homeScore + result.awayScore >= 5 ? 1 : 0; red += result.stats.home.redCards + result.stats.away.redCards; yellow += result.stats.home.yellowCards + result.stats.away.yellowCards; }
assert.ok(strongWins > weakWins * 2, '明显强队应显著更常获胜');
assert.ok(goals / 700 >= 2.0 && goals / 700 <= 3.4, '平均总进球应处于合理足球范围');
assert.ok(draws / 700 < .25, '强弱分明的对阵平局应相对较少'); assert.ok(fivePlus / 700 < .28); assert.ok(red < yellow, '红牌发生率必须明显低于黄牌');
assert.equal(matchApi.poissonSample(0, () => .5), 0, '泊松采样应支持零期望');
console.log('✓ 第四阶段测试通过：赛程、幂等结算、积分榜、数据榜、存档迁移和比赛平衡均已验证。');
