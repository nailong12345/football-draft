import { categoryOf, counts, REQUIREMENTS, rosterReady } from './utils.js';
import { initialiseTeamSetup, validateLineup, recommendRoles } from './lineupEngine.js';
import { calculateChemistry } from './chemistry.js';
import { calculateTeamRatings } from './teamRating.js';
import { defaultTactics } from './tactics.js';
import { ensureLeague } from './leagueEngine.js';
import { hydratePlayers } from '../data/playerIdentityOverrides.js';
import { createDraftProfile } from './draftEvaluation.js';
import { createExtendedPlayers } from '../data/playerExtensions.js';
import { normalisePlayers } from './playerModel.js';

export const SAVE_KEY = 'legend_eleven_draft_v1';
let lastLoadError = '';
export function getLoadError() { return lastLoadError; }
// Draft quotas are exact: 2 goalkeepers, 6 defenders, 5 midfielders and 5 forwards.
export const TARGET_COMPOSITION = { GK: 2, DEF: 6, MID: 5, FW: 5 };
export const FORMATION_NEEDS = {
  '4-3-3': { GK: 1, DEF: 4, MID: 3, FW: 3 },
  '4-2-3-1': { GK: 1, DEF: 4, MID: 5, FW: 1 },
  '4-4-2': { GK: 1, DEF: 4, MID: 4, FW: 2 },
  '3-5-2': { GK: 1, DEF: 3, MID: 5, FW: 2 },
  '3-4-3': { GK: 1, DEF: 3, MID: 4, FW: 3 },
  '4-1-2-1-2': { GK: 1, DEF: 4, MID: 5, FW: 2 }
};
const FORMATIONS = Object.keys(FORMATION_NEEDS);

export function expandPool(players) {
  if (!Array.isArray(players) || players.length < 160) throw new Error('球员数据库至少需要 160 名球员。');
  const hydrated = hydratePlayers(players);
  return normalisePlayers([...hydrated, ...createExtendedPlayers(hydrated)]);
}

export function newGame(teams, players, playerTeamId) {
  const pool = expandPool(players);
  return {
    version: 6,
    saveVersion: 6,
    phase: 'draft',
    playerTeamId,
    teams: teams.map((team, index) => ({
      ...team,
      ...createDraftProfile(index),
      draftOrder: index,
      roster: [],
      formation: FORMATIONS[index % FORMATIONS.length],
      chemistry: 0,
      starters: [],
      bench: [],
      tactics: defaultTactics(),
      lineup: [],
      roles: {},
      chemistryDetails: null,
      ratings: null,
      league: {}
    })),
    players: pool,
    draftedIds: [],
    draftSeed: (Date.now() ^ teams.reduce((sum, team) => sum + team.id.length * 97, 0)) >>> 0,
    pickNumber: 0,
    draftLog: [],
    lotteryCompleted: false,
    lotteryResult: [],
    draftOrderIds: [],
    draftViewMode: 'watch',
    draftFlow: { stage: 'LOTTERY', lotteryRevealIndex: 0, activeAiPick: null, lastEvent: null, roundAcknowledged: false },
    league: null,
    createdAt: Date.now()
  };
}

export function draftOrder(state) {
  const round = Math.floor(state.pickNumber / 8);
  const slot = state.pickNumber % 8;
  const ids = state.lotteryCompleted && state.draftOrderIds?.length === 8 ? state.draftOrderIds : state.teams.map(team => team.id);
  const teamId = ids[round % 2 === 0 ? slot : 7 - slot];
  return state.teams.findIndex(team => team.id === teamId);
}
export function currentTeam(state) { return state.teams[draftOrder(state)]; }
export function nextTeam(state) {
  if (state.pickNumber >= 143) return null;
  return state.teams[draftOrder({ ...state, pickNumber: state.pickNumber + 1 })];
}
export function save(state) { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); }
export function load() {
  lastLoadError = '';
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved || ![1, 2, 3, 4, 5, 6].includes(saved.version) || !Array.isArray(saved.teams) || saved.teams.length !== 8 || !Array.isArray(saved.players)) { lastLoadError = '存档结构无效，已回到安全主菜单。'; return null; }
    const oldVersion = saved.version;
    saved.version = 6;
    saved.saveVersion = 6;
    saved.players = normalisePlayers(hydratePlayers(saved.players));
    saved.teams?.forEach((team, index) => {
      Object.assign(team, createDraftProfile(index), { managerStyle: team.managerStyle || createDraftProfile(index).managerStyle, managerStyleLabel: team.managerStyleLabel || createDraftProfile(index).managerStyleLabel, draftPlan: team.draftPlan || createDraftProfile(index).draftPlan });
      team.roster = normalisePlayers(hydratePlayers(team.roster || []));
      team.tactics = { ...defaultTactics(), ...(team.tactics || {}) };
      if (saved.phase === 'complete' && (oldVersion < 3 || !validateLineup(team).ok)) initialiseTeamSetup(team, index, team.id !== saved.playerTeamId);
      if (team.roster?.length) {
        team.roles = { ...recommendRoles(team), ...(team.roles || {}) };
        const chemistryDetails = calculateChemistry(team);
        team.chemistryDetails = chemistryDetails;
        team.chemistry = chemistryDetails.value;
        team.ratings = calculateTeamRatings(team, chemistryDetails);
      }
    });
    if (saved.phase === 'draft') { saved.draftSeed ??= 20260721; const active = saved.teams[draftOrder(saved)]; saved.draftFlow = { stage: active?.id === saved.playerTeamId ? 'PLAYER_PICK' : 'AI_THINKING', activeAiPick: null, lastEvent: saved.draftFlow?.lastEvent || null, roundAcknowledged: Boolean(saved.draftFlow?.roundAcknowledged), ...(saved.draftFlow || {}) }; }
    if (saved.phase === 'complete') ensureLeague(saved);
    return saved;
  } catch { lastLoadError = '存档读取失败，已回到安全主菜单。'; return null; }
}
export function clearSave() { localStorage.removeItem(SAVE_KEY); }
export function available(state) { return state.players.filter(player => !state.draftedIds.includes(player.id)); }
export function formationNeed(team) { return FORMATION_NEEDS[team.formation] || FORMATION_NEEDS['4-3-3']; }

export function canDraftPlayer(team, player) {
  if (!player || team.roster.length >= 18) return false;
  const composition = counts(team.roster);
  return composition[categoryOf(player.position)] < TARGET_COMPOSITION[categoryOf(player.position)];
}

export function auditDraftState(state) {
  const issues = [];
  const ids = state.teams.flatMap(team => team.roster.map(player => player.id));
  if (new Set(ids).size !== ids.length) issues.push('存在重复选中的球员。');
  if (ids.length !== state.pickNumber || state.draftedIds.length !== state.pickNumber) issues.push('选秀顺位与阵容记录不一致。');
  if (new Set(state.draftedIds).size !== state.draftedIds.length) issues.push('已选球员记录有重复。');
  const remaining = available(state);
  Object.entries(TARGET_COMPOSITION).forEach(([role, target]) => {
    const needed = state.teams.reduce((sum, team) => sum + Math.max(0, target - counts(team.roster)[role]), 0);
    const supply = remaining.filter(player => categoryOf(player.position) === role).length;
    if (supply < needed) issues.push(`${role} 球员库存不足以完成余下选秀。`);
  });
  state.teams.forEach(team => {
    const composition = counts(team.roster);
    if (team.roster.length > 18) issues.push(`${team.name} 超过 18 人。`);
    Object.entries(TARGET_COMPOSITION).forEach(([role, maximum]) => {
      if (composition[role] > maximum) issues.push(`${team.name} 选择了过多 ${role}。`);
    });
  });
  return issues;
}

export function addPick(state, team, player, metadata = {}) {
  if (!player || state.draftedIds.includes(player.id) || !canDraftPlayer(team, player)) return false;
  team.roster.push(player);
  state.draftedIds.push(player.id);
  state.draftLog.push({ pick: state.pickNumber + 1, teamId: team.id, playerId: player.id, ...metadata });
  state.pickNumber += 1;
  const issues = auditDraftState(state);
  if (issues.length) {
    state.pickNumber -= 1;
    state.draftLog.pop();
    state.draftedIds.pop();
    team.roster.pop();
    throw new Error(`选秀保护已阻止无效选择：${issues.join(' ')}`);
  }
  if (state.pickNumber === 144) {
    const invalidTeams = state.teams.filter(team => !rosterReady(team.roster));
    if (invalidTeams.length) throw new Error('选秀结束前位置人数校验失败。');
    state.phase = 'complete';
    if (!state.batchDraftValidation) {
      state.teams.forEach((team, index) => {
        initialiseTeamSetup(team, index, team.id !== state.playerTeamId);
        const chemistryDetails = calculateChemistry(team);
        team.chemistryDetails = chemistryDetails;
        team.chemistry = chemistryDetails.value;
        team.ratings = calculateTeamRatings(team, chemistryDetails);
      });
      ensureLeague(state);
    }
  }
  if (!state.batchDraftValidation) save(state);
  return true;
}

export function chemistry(roster) {
  if (!roster.length) return 0;
  let links = 0;
  for (let first = 0; first < roster.length; first += 1) {
    for (let second = first + 1; second < roster.length; second += 1) {
      if (roster[first].nationality === roster[second].nationality || (roster[first].primeClub && roster[first].primeClub === roster[second].primeClub)) links += 1;
    }
  }
  return Math.min(100, Math.round(42 + links / Math.max(1, roster.length * 1.1)));
}
export function rosterStatus(roster) {
  const composition = counts(roster);
  return Object.entries(REQUIREMENTS).map(([role, minimum]) => `${role} ${composition[role]}/${minimum}`).join(' · ');
}
