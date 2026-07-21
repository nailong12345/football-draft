export const POSITIONS = { GK: '门将', DEF: '后卫', MID: '中场', FW: '前锋' };
export const REQUIREMENTS = { GK: 2, DEF: 6, MID: 5, FW: 5 };
export const categoryOf = (position) => {
  if (position === 'GK') return 'GK';
  if (['CB', 'LB', 'RB', 'LWB', 'RWB'].includes(position)) return 'DEF';
  if (['DM', 'CM', 'AM', 'LM', 'RM'].includes(position)) return 'MID';
  return 'FW';
};
export const initials = (text = '?') => text.split(/[\s·.]+/).filter(Boolean).slice(0, 2).map(v => v[0]).join('').toUpperCase();
export const esc = (value) => String(value).replace(/[&<>'"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[c]));
export const byOverall = (a, b) => b.overall - a.overall || a.displayName.localeCompare(b.displayName, 'zh-CN');
export const counts = (roster) => roster.reduce((all, p) => { all[categoryOf(p.position)]++; return all; }, { GK: 0, DEF: 0, MID: 0, FW: 0 });
export const rosterReady = (roster) => roster.length === 18 && Object.entries(REQUIREMENTS).every(([key, min]) => counts(roster)[key] >= min);
