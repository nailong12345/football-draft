import { normalisePosition } from './formationConfig.js';
import { chineseName, chineseCountry, chineseClub, chinesePeakOverride } from '../data/chineseLocalisation.js';

const clamp = value => Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
const number = (value, fallback = 60) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const positionGroups = {
  GK: ['GK'], DEF: ['CB', 'LB', 'RB', 'LWB', 'RWB'], MID: ['DM', 'CM', 'AM', 'LM', 'RM', 'CAM'], FW: ['ST', 'LW', 'RW', 'CF']
};
const groupOf = position => Object.entries(positionGroups).find(([, positions]) => positions.includes(normalisePosition(position)))?.[0] || 'FW';

export function isGoalkeeper(player) { return (player?.primaryPositions || [player?.primaryPosition || player?.position]).map(normalisePosition).includes('GK'); }
export function ensurePlayerSchema(player) {
  const { type: _legacyType, clubs: _legacyClubs, currentClub: _currentClub, ...base } = player || {};
  const primaryPositions = [...new Set((player.primaryPositions?.length ? player.primaryPositions : [player.primaryPosition || player.position]).filter(Boolean).map(normalisePosition))];
  const secondaryPositions = [...new Set((player.secondaryPositions || []).filter(Boolean).map(normalisePosition).filter(position => !primaryPositions.includes(position)))];
  const otherPositions = [...new Set((player.otherPositions || player.optionalPositions || []).filter(Boolean).map(normalisePosition).filter(position => !primaryPositions.includes(position) && !secondaryPositions.includes(position)))];
  const overall = clamp(number(player.overall, 60));
  const attributes = { pace: number(player.pace), shooting: number(player.shooting), passing: number(player.passing), dribbling: number(player.dribbling), defending: number(player.defending), physical: number(player.physical), stamina: number(player.stamina), creativity: number(player.creativity), offBall: number(player.offBall), defensiveAwareness: number(player.defensiveAwareness), consistency: number(player.consistency), leadership: number(player.leadership) };
  const goalkeeperAttributes = isGoalkeeper({ ...player, primaryPositions }) ? {
    handling: number(player.goalkeeperAttributes?.handling, overall), reflexes: number(player.goalkeeperAttributes?.reflexes, overall + 1), positioning: number(player.goalkeeperAttributes?.positioning, overall), oneOnOne: number(player.goalkeeperAttributes?.oneOnOne, overall - 1), aerialAbility: number(player.goalkeeperAttributes?.aerialAbility, attributes.physical), commandArea: number(player.goalkeeperAttributes?.commandArea, attributes.leadership), distribution: number(player.goalkeeperAttributes?.distribution, attributes.passing), penaltySaving: number(player.goalkeeperAttributes?.penaltySaving, overall - 2), consistency: number(player.goalkeeperAttributes?.consistency, attributes.consistency)
  } : undefined;
  const override = chinesePeakOverride(player.id), displayName = override?.[0] || chineseName(player.displayName || player.name || '未知球员'), nationality = override?.[1] || chineseCountry(player.nationality || '未知'), primeClub = override?.[2] || chineseClub(player.primeClub || player.clubs?.[0] || '独立梦幻队'), primeYear = Number(override?.[3] || player.primeYear || player.peakYear || 2000);
  return { ...base, name: displayName, displayName, nationality, overall, ...attributes, primaryPositions, secondaryPositions, otherPositions, primaryPosition: primaryPositions[0] || normalisePosition(player.position || 'ST'), position: primaryPositions[0] || normalisePosition(player.position || 'ST'), primeYear, peakYear: primeYear, primeClub, attributes, ...(goalkeeperAttributes ? { goalkeeperAttributes } : {}) };
}
export const normalisePlayers = players => (players || []).map(ensurePlayerSchema);
export function calculateGoalkeeperRating(player) {
  if (!isGoalkeeper(player)) return 18;
  const a = ensurePlayerSchema(player).goalkeeperAttributes;
  return clamp(a.handling * .25 + a.reflexes * .20 + a.positioning * .20 + a.oneOnOne * .15 + a.commandArea * .10 + a.distribution * .05 + a.consistency * .05);
}
function positionalBase(player, position) {
  const p = ensurePlayerSchema(player), a = p.attributes, slot = normalisePosition(position);
  if (slot === 'GK') return calculateGoalkeeperRating(p);
  if (positionGroups.DEF.includes(slot)) return p.overall * .35 + a.defending * .28 + a.defensiveAwareness * .16 + a.physical * .10 + a.pace * .06 + a.passing * .05;
  if (positionGroups.MID.includes(slot)) return p.overall * .30 + a.passing * .25 + a.creativity * .18 + a.dribbling * .12 + a.stamina * .08 + a.defensiveAwareness * .07;
  if (['LW', 'RW'].includes(slot)) return p.overall * .30 + a.pace * .22 + a.dribbling * .20 + a.shooting * .14 + a.passing * .09 + a.offBall * .05;
  return p.overall * .32 + a.shooting * .28 + a.offBall * .16 + a.pace * .11 + a.physical * .08 + a.dribbling * .05;
}
export function positionTier(player, position) {
  const p = ensurePlayerSchema(player), slot = normalisePosition(position), primary = p.primaryPositions;
  if (slot === 'GK' && !isGoalkeeper(p)) return { tier: '不相关位置', multiplier: .3, label: '非门将（极大惩罚）' };
  if (primary[0] === slot) return { tier: '第一主要位置', multiplier: 1, label: '第一主要位置 · 100%' };
  if (primary.slice(1).includes(slot)) return { tier: '第二主要位置', multiplier: .98, label: '第二主要位置 · 约98%' };
  if (p.secondaryPositions.includes(slot)) return { tier: '次要位置', multiplier: .92, label: '次要位置 · 约92%' };
  if (p.otherPositions.includes(slot)) return { tier: '其他位置', multiplier: .76, label: '其他位置 · 约76%' };
  if (groupOf(primary[0]) === groupOf(slot) && slot !== 'GK') return { tier: '相近位置', multiplier: .82, label: '相近位置 · 约82%' };
  return { tier: '不相关位置', multiplier: .45, label: '不相关位置 · 低于50%' };
}
export function calculatePositionRating(player, position) { const tier = positionTier(player, position); return { ...tier, rating: clamp(positionalBase(player, position) * tier.multiplier) }; }
export function positionFlexibilityScore(player) { const p = ensurePlayerSchema(player); return Math.min(14, p.primaryPositions.length * 4 + p.secondaryPositions.length * 2 + p.otherPositions.length); }
export function validatePlayers(players) {
  const ids = new Set(), issues = [];
  normalisePlayers(players).forEach(player => { if (!player.id || ids.has(player.id)) issues.push(`重复或缺失 ID: ${player.id || '?'}`); ids.add(player.id); if (!player.displayName && !player.name) issues.push(`${player.id} 缺少姓名`); if (!player.primaryPositions.length) issues.push(`${player.id} 缺少主要位置`); if (!player.primeClub || !player.primeYear) issues.push(`${player.id} 缺少巅峰俱乐部或年份`); if (isGoalkeeper(player) && !player.goalkeeperAttributes) issues.push(`${player.id} 缺少门将属性`); });
  return issues;
}
