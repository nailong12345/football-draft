const isoDate = date => date.toISOString().slice(0, 10);
export function generateSchedule(teams, season = 1, startDate = '2026-08-09') {
  if (!Array.isArray(teams) || teams.length !== 8) throw new Error('双循环联赛需要恰好 8 支球队。');
  const rotation = teams.map(team => team.id), firstLeg = [], fixed = rotation[0], moving = rotation.slice(1);
  for (let round = 0; round < 7; round += 1) {
    const row = [fixed, ...moving], games = [];
    for (let pair = 0; pair < 4; pair += 1) {
      const left = row[pair], right = row[7 - pair];
      const homeTeamId = (round + pair) % 2 === 0 ? left : right;
      const awayTeamId = homeTeamId === left ? right : left;
      games.push({ id: `s${season}-r${round + 1}-m${pair + 1}`, season, round: round + 1, homeTeamId, awayTeamId, status: round === 0 ? 'ready' : 'scheduled', simulated: false, homeScore: null, awayScore: null, stats: null, events: [], playerRatings: {}, playerOfMatchId: null, summary: '', date: isoDate(new Date(new Date(`${startDate}T12:00:00Z`).getTime() + round * 7 * 86400000)) });
    }
    firstLeg.push(games);
    moving.unshift(moving.pop());
  }
  const secondLeg = firstLeg.map((games, index) => games.map((game, matchIndex) => ({ ...game, id: `s${season}-r${index + 8}-m${matchIndex + 1}`, round: index + 8, homeTeamId: game.awayTeamId, awayTeamId: game.homeTeamId, status: 'scheduled', date: isoDate(new Date(new Date(`${startDate}T12:00:00Z`).getTime() + (index + 7) * 7 * 86400000)) })));
  return [...firstLeg.flat(), ...secondLeg.flat()];
}
export function validateSchedule(schedule, teams) {
  const errors = [], ids = new Set(), teamIds = teams.map(team => team.id);
  if (schedule.length !== 56) errors.push('比赛总数应为 56。');
  for (let round = 1; round <= 14; round += 1) {
    const games = schedule.filter(game => game.round === round), played = games.flatMap(game => [game.homeTeamId, game.awayTeamId]);
    if (games.length !== 4) errors.push(`第 ${round} 轮不等于 4 场。`);
    if (new Set(played).size !== 8) errors.push(`第 ${round} 轮有球队重复或缺席。`);
  }
  schedule.forEach(game => { if (ids.has(game.id)) errors.push('存在重复比赛 ID。'); ids.add(game.id); if (game.homeTeamId === game.awayTeamId) errors.push('存在球队对自己比赛。'); });
  teamIds.forEach(id => { const home=schedule.filter(game=>game.homeTeamId===id).length, away=schedule.filter(game=>game.awayTeamId===id).length; if(home!==7||away!==7) errors.push(`${id} 主客场不平衡。`); });
  for(let i=0;i<teamIds.length;i+=1) for(let j=i+1;j<teamIds.length;j+=1){const pair=schedule.filter(game=>[game.homeTeamId,game.awayTeamId].includes(teamIds[i])&&[game.homeTeamId,game.awayTeamId].includes(teamIds[j]));if(pair.length!==2||!pair.some(game=>game.homeTeamId===teamIds[i])||!pair.some(game=>game.homeTeamId===teamIds[j]))errors.push('对阵主客场不完整。');}
  return errors;
}
