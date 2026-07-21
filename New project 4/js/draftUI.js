import { esc, initials } from './utils.js';
import { DRAFT_PHASES } from './draftEngine.js';

const playerLabel = player => `${esc(player.displayName)} · ${esc(player.position)} · ${player.overall}`;
export function draftFlowPanel(state) {
  const flow = state.draftFlow || {}, event = flow.lastEvent, team = event && state.teams.find(item => item.id === event.teamId), player = event && state.players.find(item => item.id === event.playerId);
  if (flow.stage === DRAFT_PHASES.PLAYER_PICK) return `<section class="draft-flow ready"><b>你的选择时间</b><span>浏览球员，点击“确认选择”后将展示签约反馈。</span></section>`;
  if (flow.stage === DRAFT_PHASES.AI_THINKING) { const pending = flow.activeAiPick, thinkingTeam = state.teams.find(item => item.id === pending?.teamId); return `<section class="draft-flow thinking"><b>${esc(thinkingTeam?.name || '电脑球队')} 正在选择…</b><span>${esc(thinkingTeam?.managerStyleLabel || '经理')}正在评估阵容需求与球员价值。</span><i aria-label="正在思考"></i></section>`; }
  if (flow.stage === DRAFT_PHASES.ROUND_COMPLETE) return `<section class="draft-flow complete"><b>第 ${Math.ceil(state.pickNumber / 8)} 轮结束</b><span>蛇形顺位即将反转，准备进入下一轮。</span></section>`;
  if (!player) return '';
  const reason = event.type === 'AI_PICK' ? event.reason : '你已为球队签下这名球员。';
  return `<section class="draft-flow result"><div class="draft-flow-face">${esc(initials(player.displayName))}</div><div><b>第 ${state.pickNumber} 顺位：${esc(team?.name || '')} 选择了 ${esc(player.displayName)}</b><span>${playerLabel(player)} · ${esc(reason)}</span></div></section>`;
}
export function confirmationDialog(player, team) {
  return `<div class="draft-confirm-backdrop" role="dialog" aria-modal="true"><section class="draft-confirm"><span class="eyebrow">确认选秀</span><h2>确定选择 ${esc(player.displayName)}？</h2><p>${playerLabel(player)}</p><p>${esc(team.name)} 将获得一名 ${esc(player.position)} 球员。特性：${(player.traits || []).map(esc).join(' · ') || '全面型球员'}。</p><div class="actions"><button class="secondary" id="draft-cancel">返回查看</button><button class="primary" id="draft-confirm">确认选择</button></div></section></div>`;
}
