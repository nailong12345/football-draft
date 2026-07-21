import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const memory = new Map();
globalThis.localStorage = {
  getItem: key => memory.has(key) ? memory.get(key) : null,
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: key => memory.delete(key)
};

const [{ newGame, draftOrder, available, canDraftPlayer, load, clearSave, auditDraftState }, { resolveAiTurns }, { pickForPlayer }, { rosterReady, byOverall }] = await Promise.all([
  import('../js/gameState.js'), import('../js/aiDraft.js'), import('../js/draftEngine.js'), import('../js/utils.js')
]);
const [players, teams] = await Promise.all([
  readFile(new URL('../data/players.json', import.meta.url), 'utf8').then(JSON.parse),
  readFile(new URL('../data/teams.json', import.meta.url), 'utf8').then(JSON.parse)
]);

assert.equal(players.length, 160, 'players.json 应直接包含 160 名球员');
assert.equal(new Set(players.map(player => player.id)).size, 160, '球员 ID 必须唯一');

clearSave();
const state = newGame(teams, players, teams[0].id);
for (let pick = 0; pick < 144; pick += 1) {
  const expectedRound = Math.floor(pick / 8);
  const expectedTeam = expectedRound % 2 === 0 ? pick % 8 : 7 - (pick % 8);
  assert.equal(draftOrder({ ...state, pickNumber: pick }), expectedTeam, `第 ${pick + 1} 顺位蛇形顺序错误`);
}

resolveAiTurns(state);
assert.equal(state.pickNumber, 0, '玩家第一顺位前不应触发 AI 选择');
while (state.phase === 'draft') {
  const candidate = available(state).filter(player => canDraftPlayer(state.teams[0], player)).sort(byOverall)[0];
  assert.ok(candidate, '玩家应始终有合规可选球员');
  assert.equal(pickForPlayer(state, candidate.id), true, '玩家选择必须成功');
}

assert.equal(state.pickNumber, 144, '总签位应为 144');
assert.equal(state.draftedIds.length, 144, '应记录 144 名已选球员');
assert.equal(new Set(state.draftedIds).size, 144, '不允许重复选中球员');
assert.equal(state.teams.length, 8, '必须有 8 支球队');
state.teams.forEach(team => {
  assert.equal(team.roster.length, 18, `${team.name} 必须拥有 18 名球员`);
  assert.equal(rosterReady(team.roster), true, `${team.name} 未满足最低位置要求`);
});
assert.deepEqual(auditDraftState(state), [], '完成选秀后审计不应报告问题');

const partial = newGame(teams, players, teams[0].id);
resolveAiTurns(partial);
const firstPick = available(partial).filter(player => canDraftPlayer(partial.teams[0], player)).sort(byOverall)[0];
pickForPlayer(partial, firstPick.id);
const recovered = load();
assert.ok(recovered, 'localStorage 应恢复选秀存档');
assert.equal(recovered.pickNumber, partial.pickNumber, '恢复后的当前顺位必须一致');
assert.deepEqual(recovered.draftedIds, partial.draftedIds, '恢复后的已选球员必须一致');

console.log('✓ 选秀自动测试通过：144 名唯一球员、8 队 18 人、位置配额、蛇形顺序与存档恢复均已验证。');
