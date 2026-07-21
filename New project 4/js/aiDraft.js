import { available, addPick, currentTeam, canDraftPlayer, save } from './gameState.js';
import { evaluateDraftCandidate } from './draftEvaluation.js';
import { byOverall } from './utils.js';

export function evaluateAiPick(state, team) {
  return available(state).filter(player => canDraftPlayer(team, player)).map(player => evaluateDraftCandidate(team, player, state.pickNumber, state.draftSeed)).sort((left, right) => right.score - left.score || byOverall(left.player, right.player))[0] || null;
}
export function chooseAiPlayer(state, team) { return evaluateAiPick(state, team)?.player || null; }
export function beginAiTurn(state) {
  if (state.phase !== 'draft' || currentTeam(state).id === state.playerTeamId) return null;
  const flow = state.draftFlow || (state.draftFlow = {});
  if (!flow.activeAiPick) { const evaluation = evaluateAiPick(state, currentTeam(state)); if (!evaluation) throw new Error(`AI 无法为 ${currentTeam(state).name} 找到合规球员。`); const { player, ...details } = evaluation; flow.activeAiPick = { teamId: currentTeam(state).id, playerId: player.id, evaluation: details }; }
  flow.stage = 'AI_THINKING'; save(state); return flow.activeAiPick;
}
export function commitAiPick(state) {
  const flow = state.draftFlow || {}, pending = flow.activeAiPick;
  if (!pending || currentTeam(state)?.id !== pending.teamId) return false;
  const team = currentTeam(state), player = available(state).find(item => item.id === pending.playerId);
  if (!player || !addPick(state, team, player, { ai: true, reason: pending.evaluation.reason, evaluation: pending.evaluation })) return false;
  flow.lastEvent = { type: 'AI_PICK', teamId: team.id, playerId: player.id, reason: pending.evaluation.reason, managerStyle: pending.evaluation.managerStyle };
  flow.activeAiPick = null; flow.stage = 'AI_PICK_RESULT'; save(state); return true;
}
// Batch adapter retained for automated tests and developer simulations. The UI
// deliberately uses beginAiTurn/commitAiPick one pick at a time.
export function resolveAiTurns(state) {
  if (typeof window !== 'undefined') { state.draftFlow ??= { stage: currentTeam(state).id === state.playerTeamId ? 'PLAYER_PICK' : 'AI_THINKING', activeAiPick: null, lastEvent: null }; return state; }
  while (state.phase === 'draft' && currentTeam(state).id !== state.playerTeamId) { const team = currentTeam(state), evaluation = evaluateAiPick(state, team); if (!evaluation) throw new Error(`AI 无法为 ${team.name} 找到合规球员。`); const { player, ...details } = evaluation; addPick(state, team, player, { ai: true, reason: details.reason, evaluation: details }); }
  if (state.phase === 'draft') { state.draftFlow ??= {}; state.draftFlow.stage = 'PLAYER_PICK'; state.draftFlow.activeAiPick = null; save(state); }
  return state;
}
export function skipAiPicks(state) {
  while (state.phase === 'draft' && currentTeam(state)?.id !== state.playerTeamId) {
    const flow = state.draftFlow || (state.draftFlow = {});
    if (!flow.activeAiPick) beginAiTurn(state);
    if (!commitAiPick(state)) break;
    if (state.phase === 'draft') flow.stage = currentTeam(state)?.id === state.playerTeamId ? 'PLAYER_PICK' : 'AI_THINKING';
  }
  state.draftViewMode = 'fast'; save(state); return state;
}
