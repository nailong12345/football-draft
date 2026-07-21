import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

const memory = new Map();
globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: key => memory.delete(key) };
let checks = 0;
const check = (condition, message) => { checks += 1; assert.ok(condition, message); };
const equal = (actual, expected, message) => { checks += 1; assert.equal(actual, expected, message); };
const [players, teams] = await Promise.all([readFile(new URL('../data/players.json', import.meta.url), 'utf8').then(JSON.parse), readFile(new URL('../data/teams.json', import.meta.url), 'utf8').then(JSON.parse)]);
const game = await import('../js/gameState.js');
const draft = await import('../js/draftEngine.js');
const ai = await import('../js/aiDraft.js');
const lineup = await import('../js/lineupEngine.js');
const chemistry = await import('../js/chemistry.js');
const tactics = await import('../js/tactics.js');
const match = await import('../js/simpleMatchEngine.js');
const league = await import('../js/leagueEngine.js');
const { byOverall, rosterReady } = await import('../js/utils.js');
const { CHEMISTRY_LINKS } = await import('../data/chemistryLinks.js');
const { hydratePlayers, PLAYER_IDENTITY_OVERRIDES } = await import('../data/playerIdentityOverrides.js');

['index.html','css/style.css','css/draft-stage2.css','css/stage3.css','css/stage4.css','js/app.js','js/matchEngine.js'].forEach(file => check(existsSync(new URL(`../${file}`, import.meta.url)), `${file} 必须存在`));
equal(teams.length, 8, '必须有八支球队'); equal(new Set(teams.map(team => team.id)).size, 8, '球队 ID 必须唯一');
equal(players.length, 160, '球员池必须支持 160 人'); equal(new Set(players.map(player => player.id)).size, 160, '球员 ID 必须唯一');
equal(Object.keys(PLAYER_IDENTITY_OVERRIDES).length, 127, '扩展身份数据必须补全 127 名球员');
const hydrated = hydratePlayers(players); equal(new Set(hydrated.map(player => player.displayName)).size, 160, '游戏展示的 160 名球员必须名称唯一'); check(!hydrated.some(player => /候选/.test(player.displayName)), '游戏展示中不能残留候选占位球员');
const required = ['id','name','displayName','nationality','type','peakYear','position','secondaryPositions','overall','pace','shooting','passing','dribbling','defending','physical','stamina','creativity','offBall','defensiveAwareness','image','clubs','traits'];
players.forEach(player => { required.forEach(field => check(player[field] !== undefined && player[field] !== null && player[field] !== '', `${player.id} 缺少 ${field}`)); ['overall','pace','shooting','passing','dribbling','defending','physical','stamina','creativity','offBall','defensiveAwareness'].forEach(field => check(Number.isFinite(player[field]) && player[field] >= 0 && player[field] <= 100, `${player.id}.${field} 必须为 0-100 数值`)); });
equal(new Set(CHEMISTRY_LINKS.map(link => [...link.playerIds].sort().join('|'))).size, CHEMISTRY_LINKS.length, '特殊化学组合不能重复'); CHEMISTRY_LINKS.forEach(link => check(link.playerIds.every(id => players.some(player => player.id === id)), '特殊组合必须引用存在的球员 ID'));
Object.values(tactics.TACTIC_OPTIONS).forEach(options => check(options.includes(tactics.defaultTactics()[Object.keys(tactics.TACTIC_OPTIONS).find(key => tactics.TACTIC_OPTIONS[key] === options)]), '默认战术必须来自统一选项'));

const state = game.newGame(teams, players, teams[0].id);
ai.resolveAiTurns(state);
while (state.phase === 'draft') { const player = game.available(state).filter(candidate => game.canDraftPlayer(state.teams[0], candidate)).sort(byOverall)[0]; check(Boolean(player), '玩家回合必须始终存在合法选择'); equal(draft.pickForPlayer(state, player.id), true, '玩家选择应成功'); }
state.teams.forEach(team => { equal(team.roster.length, 18, '每队必须有 18 人'); check(rosterReady(team.roster), '选秀过程必须完成位置最低要求'); check(lineup.validateLineup(team).ok, '每队必须拥有合法首发'); check(new Set(team.bench).size === team.bench.length && !team.bench.some(id => team.starters.includes(id)), '替补与首发不得重复'); });
check(new Set(state.teams.filter(team => team.id !== state.playerTeamId).map(team => team.tactics.attackingStyle)).size >= 3, 'AI 球队应根据近似阵容特征形成多种进攻风格');
const playerTeam = state.teams[0], originalRoster = playerTeam.roster.map(player => player.id).sort();
const firstOutfield = playerTeam.lineup.findIndex(entry => entry.slot !== 'GK'), secondOutfield = playerTeam.lineup.findIndex((entry,index) => entry.slot !== 'GK' && index !== firstOutfield);
equal(lineup.assignPlayerToSlot(playerTeam, playerTeam.lineup[firstOutfield].playerId, secondOutfield).ok, true, '手动交换首发应成功'); check(lineup.validateLineup(playerTeam).ok, '交换后首发必须仍合法');
['4-2-3-1','3-5-2','4-1-2-1-2'].forEach(formation => { equal(lineup.switchFormation(playerTeam, formation).ok, true, '切换阵型应成功'); assert.deepEqual(playerTeam.roster.map(player => player.id).sort(), originalRoster); checks += 1; });
const nonGoalkeeper = playerTeam.roster.find(player => player.position !== 'GK'); equal(lineup.assignPlayerToSlot(playerTeam, nonGoalkeeper.id, 0).ok, false, '非门将不能安排为 GK');
const chem = chemistry.calculateChemistry(playerTeam); check(Number.isFinite(chem.value) && chem.value >= 0 && chem.value <= 100, '化学反应必须为有效范围'); check(chem.modifier >= -.05 && chem.modifier <= .05, '化学修正必须受限');
Object.entries(tactics.defaultTactics()).forEach(([key,value]) => check(tactics.TACTIC_OPTIONS[key].includes(value), '默认战术值必须来自枚举'));

const seeded = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const first = match.simulateSimpleMatch(state.teams[0], state.teams[1], seeded(77)); const second = match.simulateSimpleMatch(state.teams[0], state.teams[1], seeded(77));
assert.deepEqual(first, second, '同一随机种子必须得到完全一致的比赛结果'); checks += 1;
check(Object.values(first.playerRatings).length === 22 && Object.values(first.playerRatings).every(value => Number.isFinite(value) && value >= 4.5 && value <= 10), '所有首发必须获得有效评分');
check(Object.hasOwn(first.playerRatings, first.playerOfMatchId), '最佳球员必须来自本场首发');
for (const event of first.events) { const team = state.teams.find(item => item.id === event.teamId); check(team.lineup.some(entry => entry.playerId === event.scorerId), '进球者必须在本队首发'); check(!event.assistId || (team.lineup.some(entry => entry.playerId === event.assistId) && event.assistId !== event.scorerId), '助攻者必须为同队另一名首发'); check(event.minute >= 1 && event.minute <= 90, '进球分钟必须合理'); }
equal(first.events.length, first.homeScore + first.awayScore, '进球事件数必须等于最终总进球');
equal(first.cards.filter(card => card.teamId === state.teams[0].id && card.type === 'yellow').length, first.stats.home.yellowCards, '主队黄牌事件必须与统计一致');
equal(first.cards.filter(card => card.teamId === state.teams[1].id && card.type === 'red').length, first.stats.away.redCards, '客队红牌事件必须与统计一致');

league.simulateCurrentRound(state, seeded(91)); const beforeSave = JSON.stringify(state.league.schedule); game.save(state); const restored = game.load(); equal(JSON.stringify(restored.league.schedule), beforeSave, '读取存档不能重新生成或变更赛程'); equal(restored.league.currentRound, 1, '读取存档必须恢复当前轮次');
check(!restored.players.some(player => /候选/.test(player.displayName)), '旧存档读取后也必须升级为真实球员身份');
const completedId = restored.league.schedule.find(item => item.status === 'completed').id; equal(league.simulateLeagueMatch(restored, completedId, seeded(92)).ok, false, '已完成比赛不得重复结算');
memory.set(game.SAVE_KEY, '{bad json'); equal(game.load(), null, '损坏 JSON 必须安全返回空存档'); check(game.getLoadError().length > 0, '损坏 JSON 必须提供可显示错误信息');
memory.set(game.SAVE_KEY, JSON.stringify({ version: 4, phase: 'draft', teams: [], players: [] })); equal(game.load(), null, '错误结构必须安全返回空存档'); check(game.getLoadError().length > 0, '错误结构必须提供可显示错误信息');
game.clearSave(); equal(game.load(), null, '删除存档后不得保留内存存档');
console.log(`✓ 审查回归测试通过：${checks} 项断言（数据、选秀、阵容、化学、比赛、赛程和存档）。`);
