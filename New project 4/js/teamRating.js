import { calculateEffectiveRating } from './lineupEngine.js';
import { calculateGoalkeeperRating } from './playerModel.js';
const average = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
const clamp = value => Math.round(Math.max(0, Math.min(100, value)));
export function calculateTeamRatings(team, chemistry) {
  const entries = (team.lineup || []).map(entry => ({ ...entry, player: team.roster.find(player => player.id === entry.playerId) })).filter(entry => entry.player);
  const effective = entry => calculateEffectiveRating(entry.player, entry.slot).rating;
  const attack = entries.filter(entry => ['FW', 'LW', 'RW', 'AM', 'ST', 'CAM'].includes(entry.slot)).map(entry => effective(entry) * 0.35 + (entry.player.shooting || 60) * 0.25 + (entry.player.dribbling || 60) * 0.15 + (entry.player.pace || 60) * 0.15 + (entry.player.offBall || 60) * 0.1);
  const midfield = entries.filter(entry => ['DM', 'CM', 'AM', 'LM', 'RM', 'CAM'].includes(entry.slot)).map(entry => effective(entry) * 0.3 + (entry.player.passing || 60) * 0.25 + (entry.player.creativity || 60) * 0.2 + (entry.player.stamina || 60) * 0.15 + (entry.player.defensiveAwareness || 60) * 0.1);
  const defense = entries.filter(entry => ['LB', 'RB', 'CB', 'LWB', 'RWB', 'DM'].includes(entry.slot)).map(entry => effective(entry) * 0.3 + (entry.player.defending || 60) * 0.3 + (entry.player.defensiveAwareness || 60) * 0.2 + (entry.player.physical || 60) * 0.1 + (entry.player.pace || 60) * 0.1);
  const keeper = entries.filter(entry => entry.slot === 'GK').map(entry => calculateGoalkeeperRating(entry.player));
  const modifier = chemistry?.modifier || 0;
  const apply = value => clamp(value * (1 + modifier));
  return { overall: apply(average(entries.map(effective))), attack: apply(average(attack)), midfield: apply(average(midfield)), defense: apply(average(defense)), goalkeeper: apply(average(keeper)), depth: clamp(average((team.bench || []).map(id => team.roster.find(player => player.id === id)?.overall || 0))) };
}
