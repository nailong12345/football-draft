import { readFile } from 'node:fs/promises';
import { newGame, available, canDraftPlayer } from '../js/gameState.js';
import { pickForPlayer } from '../js/draftEngine.js';
import { resolveAiTurns } from '../js/aiDraft.js';
import { byOverall } from '../js/utils.js';
import { simulateSimpleMatch } from '../js/simpleMatchEngine.js';
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const [players, teams] = await Promise.all([readFile(new URL('../data/players.json', import.meta.url), 'utf8').then(JSON.parse), readFile(new URL('../data/teams.json', import.meta.url), 'utf8').then(JSON.parse)]);
let seed = 20260721; const random = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
const state = newGame(teams, players, teams[0].id); resolveAiTurns(state); while (state.phase === 'draft') { const pick = available(state).filter(player => canDraftPlayer(state.teams[0], player)).sort(byOverall)[0]; pickForPlayer(state, pick.id); }
let homeWins=0,draws=0,awayWins=0,total=0,homeGoals=0,awayGoals=0,nilNil=0,five=0,max='0-0',strongNonLoss=0,red=0,yellow=0;
for(let i=0;i<1000;i+=1){const home=state.teams[i%8],away=state.teams[(i*3+1)%8],result=simulateSimpleMatch(home,away,random),sum=result.homeScore+result.awayScore;homeWins+=result.homeScore>result.awayScore;draws+=result.homeScore===result.awayScore;awayWins+=result.homeScore<result.awayScore;homeGoals+=result.homeScore;awayGoals+=result.awayScore;total+=sum;nilNil+=result.homeScore===0&&result.awayScore===0;five+=sum>=5;red+=result.stats.home.redCards+result.stats.away.redCards;yellow+=result.stats.home.yellowCards+result.stats.away.yellowCards;if(sum>max.split('-').reduce((a,b)=>a+Number(b),0))max=`${result.homeScore}-${result.awayScore}`;const homeHigher=(home.ratings?.overall||0)>=(away.ratings?.overall||0);strongNonLoss+=(homeHigher?result.homeScore>=result.awayScore:result.awayScore>=result.homeScore);}
console.log(JSON.stringify({matches:1000,homeWinRate:(homeWins/10).toFixed(1)+'%',drawRate:(draws/10).toFixed(1)+'%',awayWinRate:(awayWins/10).toFixed(1)+'%',averageGoals:(total/1000).toFixed(2),averageHomeGoals:(homeGoals/1000).toFixed(2),averageAwayGoals:(awayGoals/1000).toFixed(2),nilNilRate:(nilNil/10).toFixed(1)+'%',fivePlusRate:(five/10).toFixed(1)+'%',maxScore:max,strongerSideNonLossRate:(strongNonLoss/10).toFixed(1)+'%',redCardRate:(red/1000).toFixed(3),yellowCardsPerMatch:(yellow/1000).toFixed(2)},null,2));
