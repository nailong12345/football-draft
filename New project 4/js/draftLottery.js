import { save } from './gameState.js';
const next = seed => (Math.imul(seed >>> 0, 1664525) + 1013904223) >>> 0;
export function runDraftLottery(state) {
  if (state.lotteryCompleted) return state.lotteryResult;
  let seed = Number(state.draftSeed || 20260721) >>> 0;
  const remaining = state.teams.map(team => ({ team, weight: Number(team.lotteryWeight) || 1 })), order = [];
  while (remaining.length) { seed = next(seed); let cursor = seed / 4294967296 * remaining.reduce((sum, item) => sum + item.weight, 0); const index = remaining.findIndex(item => (cursor -= item.weight) < 0); order.push(remaining.splice(Math.max(0, index), 1)[0].team.id); }
  state.draftSeed = seed; state.draftOrderIds = order; state.lotteryResult = order.map((teamId, index) => ({ pick: index + 1, teamId })); state.lotteryCompleted = true; state.draftFlow = { ...(state.draftFlow || {}), stage: 'LOTTERY_RESULT', lotteryRevealIndex: 0 }; save(state); return state.lotteryResult;
}
export function revealNextLotteryResult(state) { if (!state.lotteryCompleted) runDraftLottery(state); const flow = state.draftFlow || (state.draftFlow = {}); flow.lotteryRevealIndex = Math.min(8, Number(flow.lotteryRevealIndex || 0) + 1); if (flow.lotteryRevealIndex >= 8) flow.stage = state.teams.find(team => team.id === state.draftOrderIds[0])?.id === state.playerTeamId ? 'PLAYER_PICK' : 'AI_THINKING'; save(state); return flow.lotteryRevealIndex; }
export function revealAllLotteryResults(state) {
  if (!state.lotteryCompleted) runDraftLottery(state);
  const flow = state.draftFlow || (state.draftFlow = {});
  flow.lotteryRevealIndex = 8;
  flow.stage = state.teams.find(team => team.id === state.draftOrderIds[0])?.id === state.playerTeamId ? 'PLAYER_PICK' : 'AI_THINKING';
  save(state); return flow.lotteryRevealIndex;
}
