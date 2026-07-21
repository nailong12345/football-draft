export const TACTIC_OPTIONS = {
  mentality: ['防守', '平衡', '进攻'],
  attackingStyle: ['控球', '快速反击', '直接进攻', '边路进攻', '自由发挥'],
  passing: ['短传', '混合', '长传'],
  tempo: ['慢', '标准', '快'],
  pressing: ['低', '中', '高'],
  line: ['低位', '标准', '高位'],
  width: ['窄', '标准', '宽']
};
export const defaultTactics = () => ({ mentality: '平衡', attackingStyle: '控球', passing: '短传', tempo: '标准', pressing: '中', line: '标准', width: '标准' });
export function tacticSummary(tactics) { return `${tactics.mentality} · ${tactics.attackingStyle} · ${tactics.passing} · ${tactics.tempo}节奏`; }
export function recommendTactics(roster = [], variation = 0) {
  const average = field => roster.length ? roster.reduce((sum, player) => sum + (Number(player[field]) || 60), 0) / roster.length : 60;
  const pace = average('pace'), passing = average('passing'), creativity = average('creativity'), physical = average('physical'), defending = average('defending'), shooting = average('shooting'), dribbling = average('dribbling'), offBall = average('offBall');
  const profiles = [
    { style: '控球', score: passing + creativity },
    { style: '快速反击', score: pace + offBall },
    { style: '直接进攻', score: physical + shooting },
    { style: '边路进攻', score: pace + dribbling }
  ].sort((left, right) => right.score - left.score);
  const closeProfiles = profiles.filter(profile => profiles[0].score - profile.score <= 6);
  // Keep a recognisable team identity, but deliberately use the best few
  // viable profiles when the raw squad is very similar across AI teams.
  const stylePool = closeProfiles.length > 1 ? closeProfiles : profiles.slice(0, 4);
  const attackingStyle = stylePool[variation % stylePool.length].style;
  return { mentality: defending > 86 && pace < 80 ? '防守' : pace + creativity > 166 ? '进攻' : '平衡', attackingStyle, passing: attackingStyle === '控球' ? '短传' : attackingStyle === '直接进攻' ? '长传' : '混合', tempo: pace > 86 ? '快' : '标准', pressing: defending > 88 ? '高' : '中', line: defending > 88 ? '高位' : '标准', width: attackingStyle === '边路进攻' ? '宽' : '标准' };
}
