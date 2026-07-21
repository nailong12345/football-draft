import { COMMENTARY } from '../data/commentaryTemplates.js';
import { calculateEffectiveRating } from './lineupEngine.js';
import { matchStrength } from './simpleMatchEngine.js';
import { formationSlots } from './formationConfig.js';
import { assistCreationWeight, goalThreatWeight } from './goalThreat.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const sides = ['home', 'away'];
const other = side => side === 'home' ? 'away' : 'home';
const teamKey = side => `${side}TeamId`;
const randomChoice = (state, items) => items.length ? items[Math.floor(nextRandom(state) * items.length)] : null;

// A small serialisable PRNG means an interrupted match resumes on exactly the
// next random value rather than rebuilding old events after a refresh.
export function nextRandom(state) {
  state.randomState = (state.randomState + 0x6D2B79F5) >>> 0;
  let value = state.randomState;
  value = Math.imul(value ^ value >>> 15, value | 1);
  value ^= value + Math.imul(value ^ value >>> 7, value | 61);
  state.randomCalls = (state.randomCalls || 0) + 1;
  return ((value ^ value >>> 14) >>> 0) / 4294967296;
}

function player(team, id) { return team.roster.find(item => item.id === id) || null; }
function entries(team) { return (team.lineup || []).map(entry => ({ ...entry, player: player(team, entry.playerId) })).filter(entry => entry.player); }
function display(player) { return player?.displayName || player?.name || '未知球员'; }
function template(state, type, values = {}) {
  const text = randomChoice(state, COMMENTARY[type] || ['比赛继续进行。']) || '';
  return text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
}
function addEvent(state, { type, side = null, playerId = null, relatedPlayerId = null, key = false, description = '', data = {} }) {
  const id = `${state.matchId}-e${state.eventSequence++}`;
  const event = { id, minute: state.currentMinute, phase: state.phase, type, teamId: side ? state.teams[side].id : null, playerId, relatedPlayerId, key, description, ...data };
  state.eventLog.push(event);
  return event;
}
function statePlayer(state, id) { return state.playerState[id] || (state.playerState[id] = { condition: 100, rating: 6.5, yellowCards: 0, redCard: false, injured: null, onPitch: false, appeared: false, started: false, enteredMinute: null, leftMinute: null, actions: 0 }); }
function activeEntries(state, side) { const team = state.teams[side]; return state.field[side].map(entry => ({ ...entry, player: player(team, entry.playerId) })).filter(entry => entry.player && !statePlayer(state, entry.player.id).redCard && !statePlayer(state, entry.player.id).injured?.out); }
function goalkeepers(state, side) { return activeEntries(state, side).filter(entry => entry.slot === 'GK'); }
function outfield(state, side) { return activeEntries(state, side).filter(entry => entry.slot !== 'GK'); }
function scoreFor(state, side) { return state.score[side]; }
function positionDrain(slot) { return slot === 'GK' ? .045 : ['CM', 'DM', 'AM', 'LM', 'RM'].includes(slot) ? .18 : ['LW', 'RW', 'LB', 'RB', 'LWB', 'RWB'].includes(slot) ? .17 : .13; }
function tacticDrain(tactics = {}) { return (tactics.pressing === '高' ? .08 : tactics.pressing === '低' ? -.025 : 0) + (tactics.tempo === '快' ? .055 : tactics.tempo === '慢' ? -.02 : 0); }
function liveRating(state, side, kind) {
  const team = state.teams[side], current = activeEntries(state, side);
  const base = matchStrength(team, state.teams[other(side)], side === 'home').ratings;
  const relevant = current.filter(entry => kind === 'goalkeeper' ? entry.slot === 'GK' : kind === 'attack' ? !['GK', 'CB', 'LB', 'RB'].includes(entry.slot) : kind === 'defense' ? !['GK', 'ST', 'LW', 'RW', 'AM'].includes(entry.slot) : entry.slot !== 'GK');
  const fatigue = relevant.length ? relevant.reduce((sum, entry) => sum + statePlayer(state, entry.player.id).condition, 0) / relevant.length : 50;
  const redPenalty = Math.max(0, 11 - current.length) * (kind === 'defense' ? 4 : 2.5);
  const tactical = team.tactics || {};
  const mentality = tactical.mentality === '进攻' ? (kind === 'attack' ? 2 : kind === 'defense' ? -1 : 0) : tactical.mentality === '防守' ? (kind === 'defense' ? 2 : kind === 'attack' ? -1 : 0) : 0;
  const key = kind === 'goalkeeper' ? 'goalkeeper' : kind;
  return clamp((base[key] || 70) * (.83 + fatigue / 600) + mentality - redPenalty + (side === 'home' ? 1.6 : 0), 35, 100);
}
function chooseWeighted(state, candidates, scorer) {
  if (!candidates.length) return null;
  const weights = candidates.map(item => Math.max(1, scorer(item)));
  let roll = nextRandom(state) * weights.reduce((sum, value) => sum + value, 0);
  for (let index = 0; index < candidates.length; index += 1) { roll -= weights[index]; if (roll <= 0) return candidates[index]; }
  return candidates[candidates.length - 1];
}
function setPhase(state, phase) { state.phase = phase; state.isPaused = phase === 'paused'; }
function updatePossession(state, side) { state.possessionTicks[side] += 1; }
function recalcPossession(state) {
  const total = state.possessionTicks.home + state.possessionTicks.away;
  const home = total ? Math.round(state.possessionTicks.home / total * 100) : 50;
  state.matchStats.home.possession = home;
  state.matchStats.away.possession = 100 - home;
}
function updateFatigue(state) {
  sides.forEach(side => activeEntries(state, side).forEach(entry => {
    const p = statePlayer(state, entry.player.id);
    const stamina = Number(entry.player.stamina) || 70;
    const drain = Math.max(.02, positionDrain(entry.slot) + tacticDrain(state.teams[side].tactics) - (stamina - 70) / 550);
    p.condition = Number(clamp(p.condition - drain, 0, 100).toFixed(1));
  }));
}
function addRating(state, id, change) { const p = statePlayer(state, id); p.rating = Number(clamp(p.rating + change, 4, 10).toFixed(2)); }
function markAppearance(state, id, started = false) { const p = statePlayer(state, id); p.onPitch = true; p.appeared = true; p.started ||= started; if (p.enteredMinute === null) p.enteredMinute = state.currentMinute; }
function makeInitialStats() { const row = () => ({ possession: 50, shots: 0, shotsOnTarget: 0, xG: 0, corners: 0, fouls: 0, yellowCards: 0, redCards: 0, passSuccess: 78 }); return { home: row(), away: row() }; }
export function createLiveMatch(match, homeTeam, awayTeam, seed = null) {
  const initialSeed = Number.isInteger(seed) ? seed >>> 0 : ((Date.now() ^ match.id.split('').reduce((sum, char) => sum + char.charCodeAt(0), 0)) >>> 0);
  const state = { version: 1, matchId: match.id, randomSeed: initialSeed, randomState: initialSeed, randomCalls: 0, currentMinute: 0, phase: 'pre_match', period: 1, score: { home: 0, away: 0 }, isPaused: true, isCompleted: false, statsApplied: false, eventSequence: 1, eventLog: [], goalEvents: [], cards: [], substitutions: [], injuries: [], matchStats: makeInitialStats(), possessionTicks: { home: 0, away: 0 }, stoppage: { first: null, second: null }, teams: { home: homeTeam, away: awayTeam }, field: { home: [], away: [] }, bench: { home: [], away: [] }, outPlayers: { home: [], away: [] }, playerState: {}, pendingChoice: null, speed: 1 };
  sides.forEach(side => {
    const team = state.teams[side];
    state.field[side] = entries(team).map(entry => ({ playerId: entry.player.id, slot: entry.slot }));
    state.bench[side] = (team.bench || []).filter(id => !state.field[side].some(entry => entry.playerId === id));
    state.field[side].forEach(entry => markAppearance(state, entry.playerId, true));
  });
  return state;
}
export function isLiveMatch(value) { return value && value.version === 1 && value.matchId && value.score && Array.isArray(value.eventLog); }
function teamLabel(state, side) { return state.teams[side].name || state.teams[side].shortName; }
function startMatch(state) {
  if (state.phase !== 'pre_match') return;
  setPhase(state, 'first_half'); state.isPaused = false;
  addEvent(state, { type: 'kickoff', key: true, description: template(state, 'kickoff', { home: teamLabel(state, 'home'), away: teamLabel(state, 'away') }) });
}
function recordCard(state, side, offender, red = false) {
  const p = statePlayer(state, offender.player.id), stats = state.matchStats[side];
  if (red) {
    p.redCard = true; p.onPitch = false; p.leftMinute = state.currentMinute; stats.redCards += 1;
    state.field[side] = state.field[side].filter(entry => entry.playerId !== offender.player.id);
    state.cards.push({ teamId: state.teams[side].id, playerId: offender.player.id, type: 'red', minute: state.currentMinute });
    addRating(state, offender.player.id, -.8);
    addEvent(state, { type: 'red_card', side, playerId: offender.player.id, key: true, description: template(state, 'red', { player: display(offender.player), team: teamLabel(state, side) }) });
  } else {
    p.yellowCards += 1; stats.yellowCards += 1;
    state.cards.push({ teamId: state.teams[side].id, playerId: offender.player.id, type: 'yellow', minute: state.currentMinute });
    addRating(state, offender.player.id, -.18);
    addEvent(state, { type: 'yellow_card', side, playerId: offender.player.id, key: true, description: template(state, 'yellow', { player: display(offender.player) }) });
    if (p.yellowCards >= 2) recordCard(state, side, offender, true);
  }
}
function maybeFoul(state, attackingSide) {
  const defendingSide = other(attackingSide), defenders = outfield(state, defendingSide); if (!defenders.length) return false;
  const pressure = state.teams[defendingSide].tactics?.pressing === '高' ? .01 : 0;
  if (nextRandom(state) >= .09 + pressure * 2) return false;
  const offender = chooseWeighted(state, defenders, entry => (entry.player.defending || 60) + (entry.player.physical || 60));
  state.matchStats[defendingSide].fouls += 1;
  addEvent(state, { type: 'foul', side: defendingSide, playerId: offender.player.id, description: template(state, 'foul', { player: display(offender.player) }) });
  const directRed = nextRandom(state) < .006;
  if (directRed) recordCard(state, defendingSide, offender, true);
  else if (nextRandom(state) < .52 + (statePlayer(state, offender.player.id).yellowCards ? .28 : 0)) recordCard(state, defendingSide, offender);
  return true;
}
function shotType(state, attacker) { const r = nextRandom(state); if ((attacker.player.physical || 60) > 84 && r < .16) return 'header'; if ((attacker.player.shooting || 60) > 88 && r < .22) return 'long_shot'; if (r < .25) return 'counter_attack'; return 'open_play'; }
function goalAttempt(state, side, source = 'open_play') {
  const attackers = outfield(state, side); const defenders = outfield(state, other(side)); if (!attackers.length) return;
  const scorer = chooseWeighted(state, attackers, entry => goalThreatWeight(entry.player, entry.slot, { setPiece: source === 'set_piece' }));
  const keeper = goalkeepers(state, other(side))[0]; const defenderQuality = liveRating(state, other(side), 'defense');
  const condition = statePlayer(state, scorer.player.id).condition;
  const kind = source === 'penalty' ? 'penalty' : shotType(state, scorer);
  const baseXg = source === 'penalty' ? .76 : kind === 'header' ? .15 : kind === 'long_shot' ? .08 : kind === 'counter_attack' ? .20 : .13;
  const quality = clamp(baseXg + ((scorer.player.shooting || 60) - defenderQuality) / 350 + (condition - 70) / 800, .025, .78);
  const stats = state.matchStats[side]; stats.shots += 1; stats.xG = Number((stats.xG + quality).toFixed(2));
  const onTarget = source === 'penalty' || nextRandom(state) < clamp(.30 + quality * .9 + ((scorer.player.shooting || 60) - 75) / 180, .22, .86);
  if (!onTarget) { addRating(state, scorer.player.id, -.05); addEvent(state, { type: 'shot_off_target', side, playerId: scorer.player.id, description: template(state, 'shotOff', { player: display(scorer.player) }) }); return; }
  stats.shotsOnTarget += 1;
  const keeperSkill = keeper ? ((keeper.player.overall || 70) + (keeper.player.defensiveAwareness || 60)) / 2 * (.8 + statePlayer(state, keeper.player.id).condition / 500) : 40;
  const goalChance = clamp(quality + ((scorer.player.shooting || 70) - keeperSkill) / 250 + .17, .07, .92);
  if (nextRandom(state) >= goalChance) {
    if (keeper) { addRating(state, keeper.player.id, quality > .2 ? .18 : .09); addRating(state, scorer.player.id, -.04); addEvent(state, { type: quality > .23 ? 'great_save' : 'save', side: other(side), playerId: keeper.player.id, relatedPlayerId: scorer.player.id, key: quality > .23, description: template(state, quality > .23 ? 'greatSave' : 'save', { keeper: display(keeper.player), player: display(scorer.player) }) }); }
    return;
  }
  const assistants = attackers.filter(entry => entry.player.id !== scorer.player.id); const assisted = source !== 'penalty' && nextRandom(state) < .74;
  const assist = assisted ? chooseWeighted(state, assistants, entry => assistCreationWeight(entry.player, entry.slot)) : null;
  state.score[side] += 1; addRating(state, scorer.player.id, 1.05); if (assist) addRating(state, assist.player.id, .55);
  const goal = { id: `${state.matchId}-g${state.goalEvents.length + 1}`, type: 'goal', minute: state.currentMinute, teamId: state.teams[side].id, scorerId: scorer.player.id, assistId: assist?.player.id || null, penalty: source === 'penalty', isPenalty: source === 'penalty', isOwnGoal: false, goalType: kind, scoreAfterGoal: { home: state.score.home, away: state.score.away } };
  state.goalEvents.push(goal);
  addEvent(state, { type: 'goal', side, playerId: scorer.player.id, relatedPlayerId: assist?.player.id || null, key: true, description: template(state, assist ? 'assist' : 'goal', { scorer: display(scorer.player), assist: display(assist?.player), team: teamLabel(state, side) }), data: goal });
}
function maybeAttack(state, side) {
  updatePossession(state, side);
  const attackers = outfield(state, side); if (!attackers.length) return;
  const creator = chooseWeighted(state, attackers, entry => (entry.player.passing || 60) + (entry.player.creativity || 60) + (entry.player.dribbling || 60));
  const attackChance = clamp(.20 + (liveRating(state, side, 'midfield') - liveRating(state, other(side), 'midfield')) / 360 + (state.teams[side].tactics?.mentality === '进攻' ? .025 : 0), .12, .31);
  if (nextRandom(state) > attackChance) {
    if (nextRandom(state) < .35) addEvent(state, { type: 'pass', side, playerId: creator.player.id, description: template(state, 'pass', { player: display(creator.player), team: teamLabel(state, side) }) });
    return;
  }
  if (nextRandom(state) < .07) { addEvent(state, { type: 'offside', side, playerId: creator.player.id, description: template(state, 'offside', { player: display(creator.player) }) }); return; }
  if (maybeFoul(state, side)) {
    if (nextRandom(state) < .12) goalAttempt(state, side, 'penalty');
    else if (nextRandom(state) < .16) { state.matchStats[side].corners += 1; addEvent(state, { type: 'corner', side, playerId: creator.player.id, key: true, description: `${teamLabel(state, side)}获得角球。` }); if (nextRandom(state) < .18) goalAttempt(state, side, 'open_play'); }
    return;
  }
  if (nextRandom(state) < .18) { const defender = chooseWeighted(state, outfield(state, other(side)), entry => (entry.player.defending || 60) + (entry.player.defensiveAwareness || 60)); if (defender) { addRating(state, defender.player.id, .05); addEvent(state, { type: 'tackle', side: other(side), playerId: defender.player.id, description: template(state, 'tackle', { player: display(defender.player), team: teamLabel(state, other(side)) }) }); } return; }
  goalAttempt(state, side);
}
function maybeInjury(state, side) {
  const candidates = activeEntries(state, side).filter(entry => entry.slot !== 'GK'); if (!candidates.length) return;
  const tired = candidates.filter(entry => statePlayer(state, entry.player.id).condition < 55); const target = randomChoice(state, tired.length ? tired : candidates);
  const inclination = Number(target.player.injuryProneness) || 45;
  if (nextRandom(state) >= .005 + inclination / 10000 + (100 - statePlayer(state, target.player.id).condition) / 20000) return;
  const severe = nextRandom(state) < .22;
  const injury = { teamId: state.teams[side].id, playerId: target.player.id, minute: state.currentMinute, severity: severe ? 'out' : 'minor', days: severe ? 7 + Math.floor(nextRandom(state) * 18) : 0 };
  statePlayer(state, target.player.id).injured = injury; state.injuries.push(injury); addRating(state, target.player.id, severe ? -.5 : -.15);
  addEvent(state, { type: severe ? 'injury_out' : 'injury_minor', side, playerId: target.player.id, key: true, description: template(state, 'injury', { player: display(target.player) }) });
  if (severe) aiSubstitution(state, side, true);
}
function chooseAiSubstitution(state, side, forced = false) {
  if (state.substitutions.filter(item => item.side === side).length >= 5) return null;
  const current = activeEntries(state, side).filter(entry => entry.slot !== 'GK'); const bench = state.bench[side].map(id => player(state.teams[side], id)).filter(Boolean);
  if (!bench.length || !current.length) return null;
  let outgoing = current.filter(entry => statePlayer(state, entry.player.id).injured?.out)[0];
  if (!outgoing && forced) outgoing = [...current].sort((a, b) => statePlayer(state, a.player.id).condition - statePlayer(state, b.player.id).condition)[0];
  if (!outgoing) outgoing = [...current].sort((a, b) => statePlayer(state, a.player.id).condition - statePlayer(state, b.player.id).condition)[0];
  const options = bench.map(incoming => ({ incoming, score: calculateEffectiveRating(incoming, outgoing.slot).rating + (statePlayer(state, outgoing.player.id).condition < 62 ? 8 : 0) })).sort((a, b) => b.score - a.score);
  return outgoing && options[0] ? { outId: outgoing.player.id, inId: options[0].incoming.id } : null;
}
export function makeSubstitution(state, side, outId, inId, reason = 'tactical') {
  if (!isLiveMatch(state) || state.isCompleted || !sides.includes(side)) return { ok: false, message: '当前比赛不能换人。' };
  if (state.substitutions.filter(item => item.side === side).length >= 5) return { ok: false, message: '本队已用完 5 个换人名额。' };
  const outgoing = state.field[side].find(entry => entry.playerId === outId), incoming = player(state.teams[side], inId);
  if (!outgoing || !incoming || !state.bench[side].includes(inId) || statePlayer(state, outId).redCard) return { ok: false, message: '换人对象无效。' };
  state.field[side] = state.field[side].map(entry => entry.playerId === outId ? { playerId: inId, slot: entry.slot } : entry);
  state.bench[side] = state.bench[side].filter(id => id !== inId); state.outPlayers[side].push(outId);
  const outgoingState = statePlayer(state, outId); outgoingState.onPitch = false; outgoingState.leftMinute = state.currentMinute;
  const incomingState = statePlayer(state, inId); incomingState.onPitch = true; incomingState.appeared = true; incomingState.enteredMinute = state.currentMinute; incomingState.condition = Math.max(incomingState.condition, 96);
  const sub = { id: `${state.matchId}-s${state.substitutions.length + 1}`, side, teamId: state.teams[side].id, outId, inId, minute: state.currentMinute, reason };
  state.substitutions.push(sub);
  addEvent(state, { type: 'substitution', side, playerId: inId, relatedPlayerId: outId, key: true, description: template(state, 'substitution', { team: teamLabel(state, side), incoming: display(incoming), outgoing: display(player(state.teams[side], outId)) }) });
  return { ok: true, substitution: sub };
}
function aiSubstitution(state, side, forced = false) { const change = chooseAiSubstitution(state, side, forced); return change ? makeSubstitution(state, side, change.outId, change.inId, forced ? 'injury' : 'ai') : null; }
function maybeAiChanges(state) { if (state.currentMinute < 55 || state.currentMinute > 82) return; sides.forEach(side => { const used = state.substitutions.filter(item => item.side === side).length; if (used >= 3 || used >= 5) return; const tired = activeEntries(state, side).some(entry => statePlayer(state, entry.player.id).condition < 68); const chasing = scoreFor(state, side) < scoreFor(state, other(side)); if ((tired || chasing || state.currentMinute >= 66) && nextRandom(state) < .13) aiSubstitution(state, side); }); }
function minuteTick(state) {
  updateFatigue(state); const homeMid = liveRating(state, 'home', 'midfield'), awayMid = liveRating(state, 'away', 'midfield');
  const homeShare = clamp(.5 + (homeMid - awayMid) / 250 + (state.teams.home.tactics?.attackingStyle === '控球' ? .02 : 0) - (state.teams.away.tactics?.attackingStyle === '控球' ? .02 : 0), .34, .66);
  maybeAttack(state, nextRandom(state) < homeShare ? 'home' : 'away');
  if (nextRandom(state) < .20) maybeInjury(state, nextRandom(state) < .5 ? 'home' : 'away');
  maybeAiChanges(state); recalcPossession(state);
}
function stoppageFor(state, period) { const goals = state.goalEvents.filter(event => period === 1 ? event.minute <= 45 : event.minute > 45).length; const subs = state.substitutions.filter(event => period === 1 ? event.minute <= 45 : event.minute > 45).length; return period === 1 ? clamp(Math.floor(goals / 2 + subs / 3 + nextRandom(state) * 3), 0, 4) : clamp(2 + Math.floor(goals / 2 + subs / 2 + nextRandom(state) * 4), 2, 8); }
function finishHalf(state) { setPhase(state, 'half_time'); state.isPaused = true; addEvent(state, { type: 'half_time', key: true, description: template(state, 'half', { homeScore: state.score.home, awayScore: state.score.away }) }); }
function finishFull(state) { setPhase(state, 'full_time'); state.isPaused = true; state.isCompleted = true; recalcPossession(state); addEvent(state, { type: 'full_time', key: true, description: template(state, 'full', { home: teamLabel(state, 'home'), away: teamLabel(state, 'away'), homeScore: state.score.home, awayScore: state.score.away }) }); }
function startSecondHalf(state) { state.period = 2; setPhase(state, 'second_half'); state.isPaused = false; activeEntries(state, 'home').concat(activeEntries(state, 'away')).forEach(entry => { const p = statePlayer(state, entry.player.id); p.condition = clamp(p.condition + 3.5, 0, 100); }); addEvent(state, { type: 'second_half', key: true, description: template(state, 'second', {}) }); }
export function advanceLiveMatch(state, minutes = 1) {
  if (!isLiveMatch(state) || state.isCompleted || state.isPaused && state.phase !== 'pre_match') return state;
  if (state.phase === 'pre_match') startMatch(state);
  if (state.phase === 'half_time') startSecondHalf(state);
  let remaining = Math.max(1, Number(minutes) || 1);
  while (remaining-- > 0 && !state.isCompleted && !state.isPaused) {
    state.currentMinute += 1; minuteTick(state);
    if (state.period === 1 && state.currentMinute === 45) { state.stoppage.first = stoppageFor(state, 1); if (state.stoppage.first) setPhase(state, 'stoppage_time'); else finishHalf(state); }
    else if (state.period === 1 && state.currentMinute >= 45 + (state.stoppage.first || 0)) finishHalf(state);
    else if (state.period === 2 && state.currentMinute === 90) { state.stoppage.second = stoppageFor(state, 2); if (state.stoppage.second) setPhase(state, 'stoppage_time'); else finishFull(state); }
    else if (state.period === 2 && state.currentMinute >= 90 + (state.stoppage.second || 0)) finishFull(state);
  }
  return state;
}
export function resumeLiveMatch(state) { if (state.phase === 'paused') state.phase = state.previousPhase || 'first_half'; state.isPaused = false; return state; }
export function pauseLiveMatch(state) { if (!state.isCompleted && state.phase !== 'half_time') { state.previousPhase = state.phase; state.phase = 'paused'; state.isPaused = true; } return state; }
export function simulateToHalf(state) { if (state.phase === 'half_time' || state.isCompleted) return state; state.isPaused = false; while (!state.isCompleted && state.phase !== 'half_time') advanceLiveMatch(state, 1); return state; }
export function simulateToFullTime(state) { state.isPaused = false; while (!state.isCompleted) { if (state.phase === 'half_time') startSecondHalf(state); advanceLiveMatch(state, 1); } return state; }
export function simulateToNextKeyEvent(state) { const count = state.eventLog.length; state.isPaused = false; while (!state.isCompleted && state.phase !== 'half_time') { advanceLiveMatch(state, 1); if (state.eventLog.slice(count).some(event => event.key)) break; } pauseLiveMatch(state); return state; }
export function changeLiveTactics(state, side, tactics) {
  if (!isLiveMatch(state) || !sides.includes(side)) return { ok: false, message: '战术调整失败。' };
  state.teams[side].tactics = { ...(state.teams[side].tactics || {}), ...tactics };
  const summary = `${state.teams[side].tactics.mentality} / ${state.teams[side].tactics.attackingStyle} / ${state.teams[side].tactics.tempo}`;
  addEvent(state, { type: 'tactical_change', side, key: true, description: template(state, 'tactical', { team: teamLabel(state, side), summary }) });
  return { ok: true };
}
export function changeLiveFormation(state, side, formation) {
  if (!isLiveMatch(state) || !sides.includes(side)) return { ok: false, message: '阵型调整失败。' };
  const slots = formationSlots(formation), current = activeEntries(state, side);
  if (current.length !== 11 || slots.length !== 11) return { ok: false, message: '少打一人时不能自动重排完整阵型。' };
  const unused = [...current]; const next = slots.map(slot => {
    const candidates = unused.filter(entry => slot !== 'GK' || entry.player.position === 'GK');
    const best = candidates.sort((a, b) => calculateEffectiveRating(b.player, slot).rating - calculateEffectiveRating(a.player, slot).rating)[0];
    if (!best) return null;
    unused.splice(unused.indexOf(best), 1); return { playerId: best.player.id, slot };
  });
  if (next.some(entry => !entry)) return { ok: false, message: '当前场上没有可用门将，无法切换阵型。' };
  state.field[side] = next; state.teams[side].formation = formation;
  addEvent(state, { type: 'formation_change', side, key: true, description: `${teamLabel(state, side)}切换为 ${formation}。` });
  return { ok: true };
}
function finalRatings(state) {
  const ratings = {};
  Object.entries(state.playerState).forEach(([id, data]) => { if (data.appeared) ratings[id] = Number(clamp(data.rating + (data.condition < 35 ? -.25 : 0), 4, 10).toFixed(1)); });
  return ratings;
}
export function liveMatchResult(state) {
  if (!state.isCompleted) return null;
  sides.forEach(side => { const tactics = state.teams[side].tactics || {}, control = tactics.attackingStyle === '控球' ? 6 : tactics.passing === '长传' ? -3 : 0; state.matchStats[side].passSuccess = Math.round(clamp(75 + control + (state.matchStats[side].possession - 50) / 3 + (liveRating(state, side, 'midfield') - 75) / 8, 65, 94)); });
  const playerRatings = finalRatings(state); const playerOfMatchId = Object.entries(playerRatings).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || null;
  const playerAppearances = {};
  Object.entries(state.playerState).forEach(([id, data]) => { if (data.appeared) playerAppearances[id] = { started: data.started, minutes: Math.max(1, (data.leftMinute ?? state.currentMinute) - (data.enteredMinute ?? 0)), condition: data.condition, rating: playerRatings[id] }; });
  return { homeScore: state.score.home, awayScore: state.score.away, stats: state.matchStats, events: state.goalEvents, cards: state.cards, playerRatings, playerAppearances, playerOfMatchId, substitutions: state.substitutions, injuries: state.injuries, eventLog: state.eventLog, liveSummary: { stoppage: state.stoppage, randomSeed: state.randomSeed }, summary: `${state.teams.home.shortName} ${state.score.home}-${state.score.away} ${state.teams.away.shortName}` };
}
