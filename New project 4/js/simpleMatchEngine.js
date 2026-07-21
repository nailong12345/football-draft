import { calculateChemistry } from './chemistry.js';
import { calculateTeamRatings } from './teamRating.js';
import { assistCreationWeight, goalThreatWeight } from './goalThreat.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export function poissonSample(lambda, random = Math.random) {
  const limit = Math.exp(-Math.max(0, lambda)); let product = 1; let count = 0;
  do { count += 1; product *= random(); } while (product > limit && count < 10);
  return count - 1;
}
export function tacticalModifier(team, opponent) {
  const own=team.tactics||{}, other=opponent.tactics||{}; let modifier=0;
  if(own.attackingStyle==='快速反击'&&other.line==='高位')modifier+=.035;
  if(own.pressing==='高'&&other.attackingStyle==='控球'&&other.tempo==='慢')modifier+=.025;
  if(own.attackingStyle==='边路进攻'&&other.width==='窄')modifier+=.025;
  if(own.attackingStyle==='直接进攻'&&other.line==='低位')modifier-=.02;
  if(own.attackingStyle==='控球'&&(team.ratings?.midfield||0)>(opponent.ratings?.midfield||0)+3)modifier+=.02;
  return clamp(modifier,-.05,.05);
}
function baseStrength(team) {
  const chemistry = calculateChemistry(team), ratings = calculateTeamRatings(team, chemistry);
  return { chemistry, ratings };
}
export function matchStrength(team, opponent, home = false, opponentBase = null) {
  const base = baseStrength(team), other = opponentBase || baseStrength(opponent);
  const tactical = tacticalModifier({ ...team, ratings: base.ratings }, { ...opponent, ratings: other.ratings });
  const homeAdvantage = home ? .025 : 0;
  return { attackStrength:base.ratings.attack, midfieldStrength:base.ratings.midfield, defenseStrength:base.ratings.defense, goalkeeperStrength:base.ratings.goalkeeper, chemistryModifier:base.chemistry.modifier, tacticalModifier:tactical, homeAdvantage, finalTeamStrength:base.ratings.overall*(1+tactical+homeAdvantage), ratings:base.ratings, base };
}
function chooseWeighted(players, score, random) { const weights=players.map(player=>Math.max(1,score(player))), total=weights.reduce((a,b)=>a+b,0);let roll=random()*total;for(let i=0;i<players.length;i+=1){roll-=weights[i];if(roll<=0)return players[i];}return players[players.length-1]; }
function starters(team){return (team.lineup||[]).map(entry=>({player:team.roster.find(p=>p.id===entry.playerId),slot:entry.slot})).filter(entry=>entry.player);}
function makeGoals(team, count, random) { const eleven=starters(team), attackers=eleven.filter(e=>e.slot!=='GK'), events=[];for(let i=0;i<count;i+=1){const penalty=random()<.1, scorer=penalty&&team.roles?.penalties?eleven.find(e=>e.player.id===team.roles.penalties):chooseWeighted(attackers,e=>goalThreatWeight(e.player,e.slot),random);const assistants=attackers.filter(e=>e.player.id!==scorer?.player?.id);const assistant=random()<.82?chooseWeighted(assistants,e=>assistCreationWeight(e.player,e.slot),random):null;events.push({teamId:team.id,scorerId:scorer?.player?.id||attackers[0].player.id,assistId:assistant?.player.id||null,penalty,minute:Math.max(1,Math.min(90,Math.floor(random()*90)+1))});}return events.sort((a,b)=>a.minute-b.minute); }
function ratingsFor(team, goalsFor, goalsAgainst, events, cards, random) { const ratings={}; const scorers=new Map(), assists=new Map(), yellow=new Map(), red=new Map();events.filter(e=>e.teamId===team.id).forEach(e=>{scorers.set(e.scorerId,(scorers.get(e.scorerId)||0)+1);if(e.assistId)assists.set(e.assistId,(assists.get(e.assistId)||0)+1);});cards.filter(card=>card.teamId===team.id).forEach(card=>{const target=card.type==='red'?red:yellow;target.set(card.playerId,(target.get(card.playerId)||0)+1);});starters(team).forEach(({player,slot})=>{let score=6.2+(random()-.5)*.8+(goalsFor-goalsAgainst)*.12+(scorers.get(player.id)||0)*1.05+(assists.get(player.id)||0)*.55-(yellow.get(player.id)||0)*.15-(red.get(player.id)||0)*.7;if(slot==='GK'&&goalsAgainst===0)score+=.55;if(['CB','LB','RB','LWB','RWB'].includes(slot)&&goalsAgainst===0)score+=.3;ratings[player.id]=Number(clamp(score,4.5,10).toFixed(1));});return ratings;}
function makeCards(team, yellowCards, redCards, random) { const candidates=starters(team).filter(entry=>entry.slot!=='GK'), cards=[];for(let i=0;i<yellowCards;i+=1){const player=chooseWeighted(candidates,entry=>(entry.player.defending||60)+(entry.player.defensiveAwareness||60),random);cards.push({teamId:team.id,playerId:player.player.id,type:'yellow'});}for(let i=0;i<redCards;i+=1){const player=chooseWeighted(candidates,entry=>(entry.player.defending||60)+(entry.player.physical||60),random);cards.push({teamId:team.id,playerId:player.player.id,type:'red'});}return cards;}
export function simulateSimpleMatch(homeTeam, awayTeam, random = Math.random) {
  const homeBase=baseStrength(homeTeam), awayBase=baseStrength(awayTeam);
  const home=matchStrength(homeTeam,awayTeam,true,awayBase), away=matchStrength(awayTeam,homeTeam,false,homeBase);
  const homeXg=clamp(1.18+(home.attackStrength-away.defenseStrength)/34+(home.midfieldStrength-away.midfieldStrength)/85+home.homeAdvantage*2+home.tacticalModifier*2+(random()-.5)*.3,.2,3.2);
  const awayXg=clamp(1.02+(away.attackStrength-home.defenseStrength)/34+(away.midfieldStrength-home.midfieldStrength)/85+away.tacticalModifier*2+(random()-.5)*.3,.15,3);
  const homeScore=Math.min(6,poissonSample(homeXg,random)), awayScore=Math.min(6,poissonSample(awayXg,random));
  const events=[...makeGoals(homeTeam,homeScore,random),...makeGoals(awayTeam,awayScore,random)].sort((a,b)=>a.minute-b.minute);
  const homePoss=clamp(Math.round(50+(home.midfieldStrength-away.midfieldStrength)/3.6+(home.tacticalModifier-away.tacticalModifier)*25),35,65), awayPoss=100-homePoss;
  const homeShots=Math.max(homeScore,Math.round(homeXg*5.2+random()*3)),awayShots=Math.max(awayScore,Math.round(awayXg*5.2+random()*3));
  const homeOn=Math.min(homeShots,Math.max(homeScore,Math.round(homeXg*2.2+random()*2))),awayOn=Math.min(awayShots,Math.max(awayScore,Math.round(awayXg*2.2+random()*2)));
  const homeCards=Math.floor(random()*3)+(homeTeam.tactics?.pressing==='高'?1:0),awayCards=Math.floor(random()*3)+(awayTeam.tactics?.pressing==='高'?1:0),homeRed=random()<.025?1:0,awayRed=random()<.025?1:0;
  const stats={home:{possession:homePoss,shots:homeShots,shotsOnTarget:homeOn,xG:Number(homeXg.toFixed(2)),corners:Math.max(0,Math.round(homeShots/3+random()*2)),fouls:7+Math.floor(random()*8)+(homeTeam.tactics?.pressing==='高'?2:0),yellowCards:homeCards,redCards:homeRed,passSuccess:clamp(Math.round(77+(homeTeam.tactics?.attackingStyle==='控球'?7:0)+(homePoss-50)/3),68,93)},away:{possession:awayPoss,shots:awayShots,shotsOnTarget:awayOn,xG:Number(awayXg.toFixed(2)),corners:Math.max(0,Math.round(awayShots/3+random()*2)),fouls:7+Math.floor(random()*8)+(awayTeam.tactics?.pressing==='高'?2:0),yellowCards:awayCards,redCards:awayRed,passSuccess:clamp(Math.round(77+(awayTeam.tactics?.attackingStyle==='控球'?7:0)+(awayPoss-50)/3),68,93)}};
  const cards=[...makeCards(homeTeam,homeCards,homeRed,random),...makeCards(awayTeam,awayCards,awayRed,random)];
  const playerRatings={...ratingsFor(homeTeam,homeScore,awayScore,events,cards,random),...ratingsFor(awayTeam,awayScore,homeScore,events,cards,random)};const playerOfMatchId=Object.entries(playerRatings).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0][0];
  return {homeScore,awayScore,stats,events,cards,playerRatings,playerOfMatchId,strength:{home,away},summary:`${homeTeam.shortName} ${homeScore}-${awayScore} ${awayTeam.shortName}`};
}
