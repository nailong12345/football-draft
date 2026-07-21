import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const memory = new Map();
globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: key => memory.delete(key) };
const [players, teams] = await Promise.all([readFile(new URL('../data/players.json', import.meta.url), 'utf8').then(JSON.parse), readFile(new URL('../data/teams.json', import.meta.url), 'utf8').then(JSON.parse)]);
const game = await import('../js/gameState.js'); const draft = await import('../js/draftEngine.js'); const ai = await import('../js/aiDraft.js'); const { byOverall, counts, rosterReady } = await import('../js/utils.js');
const lottery = await import('../js/draftLottery.js');
let assertions = 0; const ok = (value, message) => { assertions += 1; assert.ok(value, message); }; const equal = (actual, expected, message) => { assertions += 1; assert.equal(actual, expected, message); };

const interactive = game.newGame(teams, players, teams[0].id); lottery.runDraftLottery(interactive); while ((interactive.draftFlow.lotteryRevealIndex || 0) < 8) lottery.revealNextLotteryResult(interactive); interactive.draftOrderIds = teams.map(team => team.id); interactive.draftFlow.stage = 'PLAYER_PICK'; const first = game.available(interactive).filter(player => game.canDraftPlayer(interactive.teams[0], player)).sort(byOverall)[0];
equal(interactive.draftFlow.stage, 'PLAYER_PICK'); ok(draft.pickForPlayer(interactive, first.id, { interactive: true })); equal(interactive.pickNumber, 1); equal(interactive.draftFlow.stage, 'AI_PICK_RESULT', '玩家确认后必须先展示结果，不能瞬间跳轮'); draft.advanceDraftFlow(interactive); equal(interactive.draftFlow.stage, 'AI_THINKING'); ok(interactive.draftFlow.activeAiPick?.playerId, 'AI 思考阶段必须锁定可恢复的选择'); game.save(interactive); const restored = game.load(); equal(restored.draftFlow.stage, 'AI_THINKING'); equal(restored.draftFlow.activeAiPick.playerId, interactive.draftFlow.activeAiPick.playerId, '刷新后不能重新随机生成 AI 选择'); ok(draft.confirmAiPick(restored)); equal(restored.pickNumber, 2); equal(restored.draftFlow.stage, 'AI_PICK_RESULT');

let firstRoundTotal = 0, firstRoundCount = 0, topTenTotal = 0, topTenCount = 0, allValid = true, topPlayersDrafted = true, diversity = true; const styleAverages = new Map();
for (let run = 0; run < 100; run += 1) {
  const state = game.newGame(teams, players, teams[0].id); state.draftSeed = 20260721 + run; state.batchDraftValidation = true; ai.resolveAiTurns(state);
  while (state.phase === 'draft') { const choice = game.available(state).filter(player => game.canDraftPlayer(state.teams[0], player)).sort(byOverall)[0]; ok(Boolean(choice), '玩家回合必须存在合法球员'); draft.pickForPlayer(state, choice.id); }
  const selected = state.draftLog.map(log => state.players.find(player => player.id === log.playerId)); const aiFirstRound = state.draftLog.filter(log => log.pick <= 8 && log.teamId !== state.playerTeamId).map(log => state.players.find(player => player.id === log.playerId)); firstRoundTotal += aiFirstRound.reduce((sum, player) => sum + player.overall, 0); firstRoundCount += aiFirstRound.length;
  const topTen = selected.slice(0, 10); topTenTotal += topTen.reduce((sum, player) => sum + player.overall, 0); topTenCount += topTen.length;
  topPlayersDrafted &&= state.players.filter(player => player.overall >= 95).every(player => state.draftedIds.includes(player.id));
  state.teams.forEach(team => { const composition = counts(team.roster); allValid &&= rosterReady(team.roster) && composition.GK >= 2 && composition.DEF >= 5 && composition.MID >= 5 && composition.FW >= 3; if (team.id !== state.playerTeamId) { let streak = 1; for (let index = 1; index < team.roster.length; index += 1) { streak = team.roster[index].position === team.roster[index - 1].position ? streak + 1 : 1; diversity &&= streak < 5; } } const current = styleAverages.get(team.managerStyle) || []; current.push(team.roster.reduce((sum, player) => sum + player.overall, 0) / 18); styleAverages.set(team.managerStyle, current); });
}
ok(firstRoundTotal / firstRoundCount >= 90, 'AI 第一轮平均评分必须接近或高于 90'); ok(topTenTotal / topTenCount >= 92, '前十顺位应大多来自高价值球员'); ok(allValid, '100 次选秀的全部阵容必须满足位置配额'); ok(topPlayersDrafted, '95+ 顶级球员不得无人选择'); ok(diversity, 'AI 不应连续囤积五名相同精确位置球员'); const averages = [...styleAverages.values()].map(rows => rows.reduce((sum, value) => sum + value, 0) / rows.length); ok(Math.max(...averages) - Math.min(...averages) > .15, '不同经理风格应形成可观察的阵容实力差异');
console.log(`✓ AI 选秀质量测试通过：${assertions} 项断言；100 次完整选秀中 AI 首轮均分 ${(firstRoundTotal / firstRoundCount).toFixed(2)}，前十顺位均分 ${(topTenTotal / topTenCount).toFixed(2)}。`);
