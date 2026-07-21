import { formationSlots, formationNames, normalisePosition } from './formationConfig.js';
import { categoryOf } from './utils.js';
import { defaultTactics, recommendTactics } from './tactics.js';
import { calculatePositionRating, positionTier, isGoalkeeper } from './playerModel.js';

const RELATED = new Set(['LW-RW', 'CM-DM', 'AM-CM', 'CB-LB', 'CB-RB', 'LB-LWB', 'RB-RWB', 'FW-LW', 'FW-RW', 'FW-AM', 'DM-CB', 'LM-LW', 'RM-RW']);
const clamp = value => Math.max(0, Math.min(100, Math.round(value)));
export function getPositionCompatibility(player, slotPosition) {
  if (player.primaryPositions || player.otherPositions) { const modern = positionTier(player, slotPosition); if (modern.tier === '第一主要位置') return { multiplier: 1, penalty: 0, level: modern.tier, label: modern.label }; if (modern.tier === '第二主要位置') return { multiplier: .98, penalty: 2, level: modern.tier, label: modern.label }; if (modern.tier === '次要位置') return { multiplier: .92, penalty: 8, level: modern.tier, label: modern.label }; if (modern.tier === '其他位置') return { multiplier: .76, penalty: 24, level: modern.tier, label: modern.label }; if (modern.tier === '不相关位置') return { multiplier: modern.multiplier, penalty: 100 - modern.multiplier * 100, level: modern.tier, label: modern.label }; }
  const slot = normalisePosition(slotPosition), primary = normalisePosition(player.primaryPosition || player.position);
  const secondary = (player.secondaryPositions || []).map(normalisePosition);
  if (slot === 'GK' && primary !== 'GK') return { multiplier: 0.45, penalty: 55, level: '不熟悉', label: '非门将（不可保存）' };
  if (primary === slot) return { multiplier: 1, penalty: 0, level: '主要位置', label: '主要位置 · 100%' };
  if (secondary.includes(slot)) return { multiplier: 0.97, penalty: 3, level: '次要位置', label: '次要位置 · -3%' };
  const pair = [primary, slot].sort().join('-');
  if (RELATED.has(pair) || (categoryOf(primary) === categoryOf(slot) && primary !== 'GK')) return { multiplier: 0.93, penalty: 7, level: '相近位置', label: '相近位置 · -7%' };
  return { multiplier: 0.85, penalty: 15, level: '不熟悉', label: '不熟悉位置 · -15%' };
}
export function calculateEffectiveRating(player, slotPosition) { const compatibility = getPositionCompatibility(player, slotPosition); if (!player.primaryPositions && !player.otherPositions) return { ...compatibility, rating: clamp((Number(player.overall) || 60) * compatibility.multiplier) }; const modern = calculatePositionRating(player, slotPosition); return { ...compatibility, rating: modern.rating }; }
function slotBonus(player, slot) {
  const base = calculateEffectiveRating(player, slot).rating;
  if (slot === 'GK') return base + (player.defensiveAwareness || 60) * 0.1;
  if (['CB', 'LB', 'RB', 'LWB', 'RWB'].includes(slot)) return base + (player.defending || 60) * 0.14 + (player.defensiveAwareness || 60) * 0.08;
  if (['DM', 'CM', 'AM', 'LM', 'RM', 'CAM'].includes(slot)) return base + (player.passing || 60) * 0.12 + (player.creativity || 60) * 0.08;
  return base + (player.shooting || 60) * 0.1 + (player.offBall || 60) * 0.08;
}
export function autoSelectLineup(team, formation = team.formation, previousStarters = []) {
  const slots = formationSlots(formation);
  const old = new Set(previousStarters.length ? previousStarters : (team.lineup || []).map(entry => entry.playerId));
  const candidates = slots.map((slot, originalIndex) => ({ slot, originalIndex, options: team.roster.filter(player => slot !== 'GK' || isGoalkeeper(player)).map(player => ({ player, score: slotBonus(player, slot) + (old.has(player.id) ? 1.2 : 0) })).sort((a, b) => b.score - a.score).slice(0, 12) }));
  if (candidates.some(entry => !entry.options.length)) return { ok: false, message: '阵容中没有可用门将，无法自动排阵。' };
  candidates.sort((left, right) => left.options.length - right.options.length);
  const memo = new Map();
  const solve = (index, used) => {
    if (index === candidates.length) return { score: 0, picks: [] };
    const key = `${index}:${used}`; if (memo.has(key)) return memo.get(key);
    let best = null;
    for (const option of candidates[index].options) {
      const playerIndex = team.roster.findIndex(player => player.id === option.player.id);
      if (used & (1 << playerIndex)) continue;
      const next = solve(index + 1, used | (1 << playerIndex));
      if (!next) continue;
      const result = { score: option.score + next.score, picks: [{ originalIndex: candidates[index].originalIndex, playerId: option.player.id }, ...next.picks] };
      if (!best || result.score > best.score) best = result;
    }
    memo.set(key, best); return best;
  };
  const best = solve(0, 0);
  if (!best) return { ok: false, message: '无法找到不重复的 11 人阵容。' };
  const lineup = best.picks.sort((a, b) => a.originalIndex - b.originalIndex).map((pick, index) => ({ slot: slots[index], playerId: pick.playerId }));
  return { ok: true, lineup, bench: team.roster.filter(player => !lineup.some(entry => entry.playerId === player.id)).sort((a, b) => b.overall - a.overall).slice(0, 7).map(player => player.id) };
}
export function validateLineup(team) {
  const slots = formationSlots(team.formation), lineup = team.lineup || [], ids = lineup.map(entry => entry.playerId);
  if (lineup.length !== 11 || lineup.some((entry, index) => entry.slot !== slots[index] || !entry.playerId)) return { ok: false, message: '首发必须完整对应当前阵型的 11 个位置。' };
  if (new Set(ids).size !== 11) return { ok: false, message: '同一球员不能出现在多个位置。' };
  if (!ids.every(id => team.roster.some(player => player.id === id))) return { ok: false, message: '首发包含不属于本队的球员。' };
  const goalkeeper = team.roster.find(player => player.id === lineup.find(entry => entry.slot === 'GK')?.playerId);
  if (!goalkeeper || goalkeeper.position !== 'GK') return { ok: false, message: '首发必须由门将担任 GK。' };
  return { ok: true, message: '阵容有效。' };
}
export function assignPlayerToSlot(team, playerId, slotIndex) {
  const player = team.roster.find(item => item.id === playerId), slots = formationSlots(team.formation);
  if (!player || slotIndex < 0 || slotIndex >= slots.length) return { ok: false, message: '无法找到球员或位置。' };
  if (slots[slotIndex] === 'GK' && player.position !== 'GK') return { ok: false, message: '非门将不能安排到 GK。' };
  const lineup = [...team.lineup], from = lineup.findIndex(entry => entry.playerId === playerId), target = lineup[slotIndex];
  if (from >= 0) { const targetId = target.playerId; lineup[from] = { ...lineup[from], playerId: targetId }; }
  lineup[slotIndex] = { slot: slots[slotIndex], playerId };
  team.lineup = lineup;
  team.starters = lineup.map(entry => entry.playerId);
  team.bench = team.roster.filter(item => !team.starters.includes(item.id)).map(item => item.id).slice(0, 7);
  return { ok: true, message: getPositionCompatibility(player, slots[slotIndex]).label };
}
export function switchFormation(team, formation) {
  if (!formationNames.includes(formation)) return { ok: false, message: '不支持该阵型。' };
  const proposal = autoSelectLineup(team, formation, (team.lineup || []).map(entry => entry.playerId));
  if (!proposal.ok) return proposal;
  team.formation = formation; team.lineup = proposal.lineup; team.starters = proposal.lineup.map(entry => entry.playerId); team.bench = proposal.bench;
  return { ok: true, message: `已切换为 ${formation}，并自动重新匹配位置。` };
}
function roleScore(player, role) {
  const fields = { captain: ['leadership', 'bigGame', 'consistency', 'overall'], viceCaptain: ['leadership', 'consistency', 'overall'], penalties: ['shooting', 'consistency', 'bigGame'], freeKicks: ['passing', 'shooting', 'creativity'], corners: ['passing', 'creativity', 'dribbling'] }[role];
  return fields.reduce((sum, field) => sum + (Number(player[field]) || 60), 0);
}
export function recommendRoles(team) { const pick = role => [...team.roster].sort((a, b) => roleScore(b, role) - roleScore(a, role))[0]?.id || null; return { captain: pick('captain'), viceCaptain: pick('viceCaptain'), penalties: pick('penalties'), freeKicks: pick('freeKicks'), corners: pick('corners') }; }
export function chooseAiFormation(team, index = 0) {
  const roster = team.roster, am = roster.filter(player => ['AM', 'DM'].includes(player.position)).length, wings = roster.filter(player => ['LW', 'RW', 'LM', 'RM'].includes(player.position)).length, forwards = roster.filter(player => categoryOf(player.position) === 'FW').length;
  if (am >= 4) return '4-2-3-1'; if (wings >= 4) return index % 2 ? '3-4-3' : '4-3-3'; if (forwards >= 5) return index % 2 ? '3-5-2' : '4-4-2'; return ['4-3-3', '4-2-3-1', '4-4-2', '3-5-2', '3-4-3', '4-1-2-1-2'][index % 6];
}
export function initialiseTeamSetup(team, index = 0, ai = false) {
  if (!team.roster?.length) return team;
  team.formation = ai ? chooseAiFormation(team, index) : (formationNames.includes(team.formation) ? team.formation : '4-3-3');
  team.tactics = { ...defaultTactics(), ...(team.tactics || {}) };
  if (ai) team.tactics = recommendTactics(team.roster, index);
  const proposal = autoSelectLineup(team, team.formation);
  if (proposal.ok) { team.lineup = proposal.lineup; team.starters = proposal.lineup.map(entry => entry.playerId); team.bench = proposal.bench; }
  team.roles = { ...recommendRoles(team), ...(team.roles || {}) };
  return team;
}
