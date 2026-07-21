import { CHEMISTRY_LINKS } from '../data/chemistryLinks.js';
import { categoryOf } from './utils.js';

const nearbyRoles = new Set(['DEF-GK', 'DEF-MID', 'FW-MID', 'DEF-DEF', 'MID-MID']);
const clamp = value => Math.max(0, Math.min(100, Math.round(value)));
export function chemistryGrade(value) { return value < 40 ? '混乱' : value < 60 ? '一般' : value < 75 ? '良好' : value < 90 ? '优秀' : '传奇默契'; }
export function calculateChemistry(team) {
  const starters = (team.lineup || []).map(entry => team.roster.find(player => player.id === entry.playerId)).filter(Boolean);
  if (starters.length !== 11) return { value: 0, grade: '混乱', modifier: -0.05, positive: [], negative: ['首发人数不足 11 人'], specialLinks: [], tacticalFit: '未完成阵容' };
  let score = 36, national = 0, clubs = 0, eras = 0, positions = 0;
  for (let i = 0; i < starters.length; i += 1) for (let j = i + 1; j < starters.length; j += 1) {
    const left = starters[i], right = starters[j];
    if (left.nationality === right.nationality) { score += 1.6; national += 1; }
    if (left.primeClub && left.primeClub === right.primeClub) { score += 1.4; clubs += 1; }
    const gap = Math.abs((left.peakYear || 2000) - (right.peakYear || 2000));
    if (gap <= 5) { score += 0.8; eras += 1; } else if (gap <= 10) { score += 0.35; eras += 1; }
    const pair = [categoryOf(left.position), categoryOf(right.position)].sort().join('-');
    if (nearbyRoles.has(pair)) { score += 0.35; positions += 1; }
  }
  const specialLinks = CHEMISTRY_LINKS.filter(link => link.playerIds.every(id => starters.some(player => player.id === id)));
  score += specialLinks.reduce((sum, link) => sum + link.bonus, 0);
  const traits = starters.flatMap(player => player.traits || []);
  const style = team.tactics?.attackingStyle || '控球';
  let tacticScore = 0;
  if (style === '控球' && traits.some(trait => /组织|控球|节拍/.test(trait))) tacticScore += 3;
  if (style === '快速反击' && starters.filter(player => (player.pace || 0) >= 88).length >= 2) tacticScore += 3;
  if (style === '直接进攻' && starters.filter(player => (player.physical || 0) >= 88).length >= 2) tacticScore += 3;
  if (style === '边路进攻' && starters.some(player => ['LW', 'RW', 'LB', 'RB'].includes(player.position))) tacticScore += 2;
  score += tacticScore;
  const value = clamp(score);
  const positive = [`${national} 条国家联系`, `${clubs} 条俱乐部联系`, `${eras} 条时代联系`, `${positions} 条位置联系`].filter((text, index) => Number(text.split(' ')[0]) > 0).slice(0, 3);
  if (tacticScore) positive.push(`战术“${style}”适配`);
  const negative = [];
  if (national + clubs < 5) negative.push('共同经历较少');
  if (!tacticScore) negative.push('当前战术适配有限');
  return { value, grade: chemistryGrade(value), modifier: Math.max(-0.05, Math.min(0.05, (value - 60) / 800)), positive, negative, specialLinks: specialLinks.map(link => link.label), tacticalFit: tacticScore ? '良好适配' : '一般适配' };
}
