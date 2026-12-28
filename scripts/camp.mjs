export const WEATHER=Object.freeze({mild:0,uncomfortable:1,severe:2});
export const SHELTER_DC=Object.freeze({safe:10,exposed:12,hostile:15});
export const COOK_DC=Object.freeze({warm:10,feast:15});
export const WATCH_TURNS=4;
export const MAX_REQUESTS=2;
const integer=(v,fallback=0)=>Number.isFinite(Number(v))?Math.trunc(Number(v)):fallback;
const cap=(v,min,max)=>Math.min(max,Math.max(min,v));
export const defaultCamp=()=>({weather:"mild",shelter:0,shelterRoll:0,hasTent:false,hasFirewood:false,builder:"",cook:"",cookRoll:0,forager:"",watchers:[],escort:false,granted:0,refused:0,sleepers:[],storytellers:[],hidden:false,foraged:0});
export function normalizeCamp(raw){
  const source=raw&&typeof raw==="object"?raw:{};
  const granted=cap(integer(source.granted),0,MAX_REQUESTS);
  const text=v=>typeof v==="string"?v:"",list=v=>[...new Set(Array.isArray(v)?v.filter(x=>typeof x==="string"&&x):[])];
  return {
    weather:Object.hasOwn(WEATHER,source.weather)?source.weather:"mild",
    shelter:cap(integer(source.shelter),0,2),
    shelterRoll:cap(integer(source.shelterRoll),-10,60),
    hasTent:source.hasTent===true,
    hasFirewood:source.hasFirewood===true,
    builder:text(source.builder),
    cook:text(source.cook),
    cookRoll:cap(integer(source.cookRoll),-10,60),
    forager:text(source.forager),
    watchers:list(source.watchers),
    escort:source.escort===true,
    granted,
    refused:cap(integer(source.refused),0,MAX_REQUESTS-granted),
    sleepers:list(source.sleepers),
    storytellers:list(source.storytellers),
    hidden:source.hidden===true,
    foraged:cap(integer(source.foraged),0,99)
  };
}
export function weatherFromRoll(roll){const n=integer(roll);return n>=6?"severe":n>=4?"uncomfortable":"mild";}
export function shelterLevel(camp,environment="safe"){
  const c=normalizeCamp(camp);
  if(!c.shelter)return 0;
  if(c.shelterRoll<(SHELTER_DC[environment]??SHELTER_DC.safe))return 0;
  return c.shelter===2&&!(c.hasTent&&c.hasFirewood)?1:c.shelter;
}
export const hasFire=(camp,level)=>normalizeCamp(camp).hasFirewood||level===2;
export function watchTurns(camp){const c=normalizeCamp(camp);return c.escort?WATCH_TURNS:Math.min(WATCH_TURNS,c.watchers.length);}
export function cookTier(roll){const n=integer(roll);return n>=COOK_DC.feast?"feast":n>=COOK_DC.warm?"warm":"burnt";}
export const COOK_RELIEF=Object.freeze({burnt:0,warm:1,feast:2});
export const defaultToggles=()=>({weather:true,shelter:true,cooking:true,watch:true,requests:true});
export function campOutcome(camp,{environment="safe",actorUuid="",ate=true,toggles={},caps={}}={}){
  const c=normalizeCamp(camp),on={...defaultToggles(),...toggles};
  const reductionCap=cap(integer(caps.reduction,3),0,99),increaseCap=cap(integer(caps.increase,3),0,99);
  const hostile=environment==="hostile";
  const level=on.shelter?shelterLevel(c,environment):0;
  const lines=[];
  const add=(key,label,delta,extra={})=>{if(delta)lines.push({key,label,delta,...extra});};
  if(on.weather)add("weather",c.weather,Math.max(0,WEATHER[c.weather]-level));
  if(on.shelter&&level===2&&!c.watchers.includes(actorUuid))add("comfort","comfort",-1);
  if(on.cooking&&c.cook&&hasFire(c,level)&&ate){const tier=cookTier(c.cookRoll);add("cooking",tier,-COOK_RELIEF[tier]);}
  if(on.watch){
    const turns=watchTurns(c);
    const base=turns===0?(hostile?2:1):turns<WATCH_TURNS?(hostile?1:0):0;
    add("watch",turns===0?"none":turns<WATCH_TURNS?"partial":"full",base);
    if(c.escort)add("escort","escort",-1);
  }
  if(c.sleepers.includes(actorUuid))add("sleep","sleep",-1);
  if(c.storytellers.includes(actorUuid))add("story","story",-1);
  if(c.hidden&&environment!=="safe")add("hidden","hidden",-1);
  if(on.requests){add("granted","granted",-c.granted);add("refused","refused",c.refused);}
  const increase=lines.filter(l=>l.delta>0).reduce((n,l)=>n+l.delta,0);
  const reduction=lines.filter(l=>l.delta<0).reduce((n,l)=>n-l.delta,0);
  const appliedIncrease=Math.min(increase,increaseCap),appliedReduction=Math.min(reduction,reductionCap);
  return {lines,delta:appliedIncrease-appliedReduction,increase,reduction,capped:appliedIncrease<increase||appliedReduction<reduction,shelter:level,fire:hasFire(c,level),turns:watchTurns(c)};
}
