import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const memory = new Map();
globalThis.localStorage = { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, String(value)), removeItem: key => memory.delete(key) };

const [players, teams] = await Promise.all([
  readFile(new URL('../data/players.json', import.meta.url), 'utf8').then(JSON.parse),
  readFile(new URL('../data/teams.json', import.meta.url), 'utf8').then(JSON.parse)
]);
const game = await import('../js/gameState.js');
const draft = await import('../js/draftEngine.js');
const ai = await import('../js/aiDraft.js');
const formations = await import('../js/formationConfig.js');
const lineup = await import('../js/lineupEngine.js');
const chemistry = await import('../js/chemistry.js');
const ratings = await import('../js/teamRating.js');
const { byOverall } = await import('../js/utils.js');

Object.values(formations.FORMATIONS).forEach(slots => assert.equal(slots.length, 11, '每种阵型必须正好有 11 个槽位'));
Object.entries(formations.FORMATIONS).forEach(([name, slots]) => { const layout = formations.formationLayout(name); assert.equal(layout.length, slots.length, 'Every formation slot needs a tactical-pitch coordinate'); layout.forEach(([x, y]) => { assert.ok(x >= 0 && x <= 100 && y >= 0 && y <= 100, 'Pitch coordinates must remain within range'); }); });
const messi = players.find(player => player.id === 'messi');
assert.equal(lineup.calculateEffectiveRating(messi, 'ST').rating, messi.overall, '主要位置不应有惩罚');
assert.equal(lineup.calculateEffectiveRating(messi, 'CAM').rating, Math.round(messi.overall * 0.97), '次要位置应下降约 3%');
assert.equal(lineup.calculateEffectiveRating(messi, 'LW').rating, Math.round(messi.overall * 0.93), '相近位置应下降约 7%');
assert.equal(lineup.calculateEffectiveRating(messi, 'CB').rating, Math.round(messi.overall * 0.85), '不熟悉位置应下降约 15%');

const state = game.newGame(teams, players, teams[0].id);
ai.resolveAiTurns(state);
while (state.phase === 'draft') {
  const candidate = game.available(state).filter(player => game.canDraftPlayer(state.teams[0], player)).sort(byOverall)[0];
  assert.ok(candidate, '应有可选球员');
  assert.equal(draft.pickForPlayer(state, candidate.id), true);
}

state.teams.forEach((team, index) => {
  assert.equal(lineup.validateLineup(team).ok, true, `${team.name} 应有合法首发`);
  assert.equal(team.lineup.length, 11, `${team.name} 首发应为 11 人`);
  assert.equal(new Set(team.lineup.map(entry => entry.playerId)).size, 11, `${team.name} 首发不能重复`);
  assert.equal(team.roster.find(player => player.id === team.lineup.find(entry => entry.slot === 'GK').playerId).position, 'GK', `${team.name} 首发必须有门将`);
  const before = team.roster.map(player => player.id).sort();
  assert.equal(lineup.switchFormation(team, formations.formationNames[(index + 2) % formations.formationNames.length]).ok, true, '切换阵型应成功');
  assert.deepEqual(team.roster.map(player => player.id).sort(), before, '切换阵型不能丢失球员归属');
  const chem = chemistry.calculateChemistry(team);
  assert.ok(chem.value >= 0 && chem.value <= 100, '化学反应必须在 0 到 100 之间');
  assert.ok(chem.modifier >= -0.05 && chem.modifier <= 0.05, '化学反应修正不能超过 ±5%');
  const teamRatings = ratings.calculateTeamRatings(team, chem);
  assert.ok(teamRatings.overall >= 0 && teamRatings.overall <= 100, '球队总体能力必须有效');
  Object.values(team.roles).forEach(id => assert.ok(team.roster.some(player => player.id === id), '队长与定位球人选必须来自本队'));
});

const oldSave = JSON.parse(JSON.stringify(state));
oldSave.version = 2;
oldSave.teams.forEach(team => { delete team.lineup; delete team.roles; delete team.chemistryDetails; delete team.ratings; team.tactics = { mentality: '平衡', style: '控球' }; });
memory.set(game.SAVE_KEY, JSON.stringify(oldSave));
const migrated = game.load();
assert.equal(migrated.version, 6, '旧存档应迁移到当前版本');
migrated.teams.forEach(team => {
  assert.equal(lineup.validateLineup(team).ok, true, '迁移后应生成合法阵容');
  assert.ok(team.tactics.attackingStyle, '迁移后应补齐战术');
  assert.ok(team.roles.captain, '迁移后应补齐角色');
});

console.log('✓ 第三阶段测试通过：阵型、自动排阵、位置适配、化学反应、AI 阵容、存档迁移均已验证。');
