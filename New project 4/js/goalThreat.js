// Shared scorer-selection model for fast and live matches.  Slot role carries
// the largest influence, then individual finishing data and current context.
const ROLE_MULTIPLIER = {
  ST: 4.4, CF: 4.1,
  LW: 2.8, RW: 2.8,
  AM: 2.45, CAM: 2.45,
  LM: 1.85, RM: 1.85,
  CM: 1.28, DM: .72,
  LB: .58, RB: .58, LWB: .82, RWB: .82,
  CB: .34, GK: .01
};

export function goalRoleMultiplier(slot) {
  return ROLE_MULTIPLIER[slot] ?? .55;
}

export function goalThreatWeight(player = {}, slot, { setPiece = false } = {}) {
  const shooting = Number(player.shooting) || 55;
  const offBall = Number(player.offBall) || 55;
  const pace = Number(player.pace) || 55;
  const physical = Number(player.physical) || 55;
  const finishing = shooting * 1.18 + offBall * .72 + pace * .16;
  // Centre-backs can still be dangerous from a corner, but remain unlikely
  // scorers in normal open play.
  const setPieceBoost = setPiece && ['CB', 'LB', 'RB', 'LWB', 'RWB'].includes(slot) ? 1.55 + physical / 250 : 1;
  return Math.max(1, finishing * goalRoleMultiplier(slot) * setPieceBoost);
}

export function assistCreationWeight(player = {}, slot) {
  const passing = Number(player.passing) || 55;
  const creativity = Number(player.creativity) || 55;
  const dribbling = Number(player.dribbling) || 55;
  const roleBonus = ['CM', 'AM', 'CAM'].includes(slot) ? 22 : ['LW', 'RW', 'LM', 'RM'].includes(slot) ? 16 : ['LB', 'RB', 'LWB', 'RWB'].includes(slot) ? 7 : 0;
  return passing + creativity + dribbling * .25 + roleBonus;
}
