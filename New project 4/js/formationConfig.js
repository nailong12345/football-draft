export const FORMATIONS = {
  '4-3-3': ['GK', 'LB', 'CB', 'CB', 'RB', 'CM', 'CM', 'CM', 'LW', 'ST', 'RW'],
  '4-2-3-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'DM', 'LW', 'CAM', 'RW', 'ST'],
  '4-4-2': ['GK', 'LB', 'CB', 'CB', 'RB', 'LM', 'CM', 'CM', 'RM', 'ST', 'ST'],
  '3-5-2': ['GK', 'CB', 'CB', 'CB', 'LWB', 'CM', 'CM', 'CM', 'RWB', 'ST', 'ST'],
  '3-4-3': ['GK', 'CB', 'CB', 'CB', 'LM', 'CM', 'CM', 'RM', 'LW', 'ST', 'RW'],
  '4-1-2-1-2': ['GK', 'LB', 'CB', 'CB', 'RB', 'DM', 'CM', 'CM', 'CAM', 'ST', 'ST']
};
export const formationNames = Object.keys(FORMATIONS);
export const formationSlots = formation => FORMATIONS[formation] || FORMATIONS['4-3-3'];
// X/Y percentage coordinates for the portrait tactical pitch.  Entries use
// the same stable index as FORMATIONS so duplicate positions (two CBs, etc.)
// still receive their own correct place on the field.
export const FORMATION_LAYOUTS = {
  '4-3-3': [[50,92],[15,73],[38,75],[62,75],[85,73],[28,49],[50,52],[72,49],[16,22],[50,12],[84,22]],
  '4-2-3-1': [[50,92],[15,73],[38,75],[62,75],[85,73],[36,55],[64,55],[18,33],[50,31],[82,33],[50,12]],
  '4-4-2': [[50,92],[15,73],[38,75],[62,75],[85,73],[15,50],[39,51],[61,51],[85,50],[34,18],[66,18]],
  '3-5-2': [[50,92],[26,74],[50,76],[74,74],[12,53],[30,50],[50,51],[70,50],[88,53],[34,18],[66,18]],
  '3-4-3': [[50,92],[26,74],[50,76],[74,74],[16,52],[39,52],[61,52],[84,52],[18,22],[50,12],[82,22]],
  '4-1-2-1-2': [[50,92],[15,73],[38,75],[62,75],[85,73],[50,57],[34,45],[66,45],[50,31],[34,14],[66,14]]
};
export const formationLayout = formation => FORMATION_LAYOUTS[formation] || FORMATION_LAYOUTS['4-3-3'];
export const normalisePosition = position => ({ ST: 'FW', CF: 'FW', CAM: 'AM', CDM: 'DM' }[position] || position);
