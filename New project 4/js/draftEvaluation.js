import { categoryOf, counts } from './utils.js';
import { FORMATION_NEEDS, TARGET_COMPOSITION } from './gameState.js';
import { positionFlexibilityScore } from './playerModel.js';

export const MANAGER_STYLES = [
  { id: 'galactico', label: '银河战舰型', description: '偏爱超级巨星与进攻火力', formation: '4-3-3', weights: { overall: 1.16, star: 1.28, attack: 1.18 } },
  { id: 'balanced', label: '平衡建队型', description: '优先补足阵容短板', formation: '4-2-3-1', weights: { need: 1.25, balance: 1.24 } },
  { id: 'defensive', label: '防守大师型', description: '重视门将、防线与后腰', formation: '4-4-2', weights: { defense: 1.28, need: 1.12 } },
  { id: 'possession', label: '传控球队型', description: '寻找传球与创造力出色的中场', formation: '4-2-3-1', weights: { technical: 1.3, midfield: 1.24 } },
  { id: 'counter', label: '速度反击型', description: '偏好速度型边锋与终结者', formation: '3-4-3', weights: { pace: 1.3, attack: 1.2 } },
  { id: 'balanced', label: '平衡建队型', description: '优先补足阵容短板', formation: '3-5-2', weights: { need: 1.2, balance: 1.2 } },
  { id: 'defensive', label: '防守大师型', description: '重视门将、防线与后腰', formation: '4-1-2-1-2', weights: { defense: 1.25, need: 1.1 } },
  { id: 'possession', label: '传控球队型', description: '寻找传球与创造力出色的中场', formation: '4-3-3', weights: { technical: 1.26, midfield: 1.2 } }
];

const clamp = (value, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
const roleAttributes = {
  GK: ['overall', 'defensiveAwareness', 'consistency', 'leadership'],
  DEF: ['overall', 'defending', 'defensiveAwareness', 'physical', 'pace'],
  MID: ['overall', 'passing', 'creativity', 'dribbling', 'stamina'],
  FW: ['overall', 'shooting', 'offBall', 'pace', 'dribbling']
};
const attackPositions = new Set(['ST', 'LW', 'RW', 'AM', 'LM', 'RM']);
const defensivePositions = new Set(['GK', 'CB', 'LB', 'RB', 'LWB', 'RWB', 'DM']);

export function createDraftProfile(index = 0) {
  const style = MANAGER_STYLES[index % MANAGER_STYLES.length];
  return { managerStyle: style.id, managerStyleLabel: style.label, draftPlan: { targetFormation: style.formation, phases: ['核心球星', '首发骨架', '阵容深度'], priorities: style.id === 'defensive' ? ['GK', 'DEF', 'MID'] : style.id === 'possession' ? ['MID', 'DEF', 'FW'] : style.id === 'counter' ? ['FW', 'MID', 'DEF'] : ['FW', 'MID', 'DEF'] } };
}
export function managerProfile(team) { return MANAGER_STYLES.find(style => style.id === team.managerStyle && style.label === team.managerStyleLabel) || MANAGER_STYLES[team.draftOrder % MANAGER_STYLES.length]; }
function positionalNeed(team, player) {
  const role = categoryOf(player.position), current = counts(team.roster), need = (FORMATION_NEEDS[team.draftPlan?.targetFormation || team.formation] || FORMATION_NEEDS['4-3-3'])[role] || 0;
  const remainingPicks = 18 - team.roster.length, minimum = { GK: 2, DEF: 5, MID: 5, FW: 3 }[role];
  const minimumGap = Math.max(0, minimum - current[role]);
  const formationGap = Math.max(0, need - current[role]);
  const urgency = minimumGap && remainingPicks <= minimumGap + 3 ? 30 : 0;
  const overstock = current[role] >= (TARGET_COMPOSITION[role] - 1) ? 30 : current[role] >= need + 2 ? 14 : 0;
  return clamp(28 + minimumGap * 19 + formationGap * 11 + urgency - overstock);
}
function balanceScore(team, player) {
  const role = categoryOf(player.position), current = counts(team.roster), remaining = 18 - team.roster.length;
  const totalMissing = Object.entries(TARGET_COMPOSITION).reduce((sum, [key, target]) => sum + Math.max(0, target - current[key]), 0);
  const roleMissing = Math.max(0, TARGET_COMPOSITION[role] - current[role]);
  const safe = roleMissing >= 1 ? 78 : 12;
  const deadline = remaining <= totalMissing + 2 && roleMissing ? 22 : 0;
  return clamp(safe + deadline - (current[role] > TARGET_COMPOSITION[role] - 2 ? 35 : 0));
}
export function draftValueScore(player) {
  const role = categoryOf(player.position), attrs = roleAttributes[role];
  const key = mean(attrs.slice(1).map(field => Number(player[field]) || 60));
  const roleValue = role === 'GK' ? 4 : role === 'MID' ? 3 : role === 'FW' ? 5 : 2;
  return clamp((Number(player.overall) || 60) * .76 + key * .22 + roleValue);
}
export function starPowerScore(player) {
  const overall = Number(player.overall) || 60, traits = (player.traits || []).length;
  const legacy = player.type === '传奇' ? 9 : 0;
  const iconic = overall >= 96 ? 14 : overall >= 93 ? 8 : overall >= 90 ? 4 : 0;
  return clamp(overall * .72 + traits * 2 + legacy + iconic);
}
function styleBonus(team, player) {
  const style = managerProfile(team), w = style.weights || {}, role = categoryOf(player.position);
  let bonus = 0;
  if (w.attack && (role === 'FW' || attackPositions.has(player.position))) bonus += 7 * w.attack;
  if (w.defense && (role === 'GK' || defensivePositions.has(player.position))) bonus += 8 * w.defense;
  if (w.midfield && role === 'MID') bonus += 8 * w.midfield;
  if (w.technical) bonus += ((Number(player.passing) || 60) + (Number(player.creativity) || 60) - 140) / 4 * w.technical;
  if (w.pace) bonus += ((Number(player.pace) || 60) - 72) / 3 * w.pace;
  return bonus;
}
function chemistryFit(player, roster) { return clamp(roster.reduce((sum, mate) => sum + (mate.nationality === player.nationality ? 2.2 : 0) + (mate.primeClub && mate.primeClub === player.primeClub ? 1.4 : 0), 0), 0, 12); }
export function evaluateDraftCandidate(team, player, pickNumber = 0, draftSeed = 0) {
  const profile = managerProfile(team), role = categoryOf(player.position), value = draftValueScore(player), need = positionalNeed(team, player), balance = balanceScore(team, player), star = starPowerScore(player);
  const planStage = team.roster.length < 5 ? 0 : team.roster.length < 12 ? 1 : 2;
  const planRole = team.draftPlan?.priorities?.[planStage];
  const planBonus = role === planRole ? 6 : 0;
  const sameExactPosition = team.roster.filter(mate => mate.position === player.position).length;
  const exactPositionPenalty = sameExactPosition >= 3 ? 32 + (sameExactPosition - 2) * 22 : sameExactPosition >= 2 ? 13 : 0;
  const hash = (Number(draftSeed) + pickNumber * 1103515245 + player.id.split('').reduce((sum, char) => sum * 31 + char.charCodeAt(0), 7)) >>> 0;
  const deterministicVariance = (hash % 101);
  const flexibility = positionFlexibilityScore(player);
  // Elite players should remain genuine early-draft targets.  This is a bounded
  // premium, not a random shortcut: a team still has to reserve enough picks
  // for its mandatory positional quotas.
  const elitePremium = player.overall >= 95 ? 38 + (player.overall - 95) * 4 : player.overall >= 92 ? 12 : 0;
  const weighted = value * .45 * (profile.weights?.overall || 1) + need * .25 * (profile.weights?.need || 1) + balance * .15 * (profile.weights?.balance || 1) + star * .10 * (profile.weights?.star || 1) + deterministicVariance * .05 + planBonus + styleBonus(team, player) + chemistryFit(player, team.roster) + flexibility * .35 + elitePremium - exactPositionPenalty;
  const reason = need >= 70 ? `球队急需补强${role === 'GK' ? '门将位置' : role === 'DEF' ? '防线' : role === 'MID' ? '中场' : '锋线'}` : profile.id === 'defensive' && defensivePositions.has(player.position) ? '防守大师型经理锁定了防线核心' : profile.id === 'possession' && role === 'MID' ? '球队需要创造型中场核心' : profile.id === 'counter' && role === 'FW' ? '速度反击体系需要冲击力' : star >= 80 ? '高星级球员具备建队核心价值' : '综合实力与阵容平衡最优';
  return { player, score: Number(weighted.toFixed(2)), draftValueScore: Number(value.toFixed(1)), positionNeedScore: Number(need.toFixed(1)), squadBalanceScore: Number(balance.toFixed(1)), starPowerScore: Number(star.toFixed(1)), positionFlexibilityScore: flexibility, role, reason, managerStyle: profile.label };
}
