// Regras da tela do acampamento, sem dependência do Foundry.
// O mestre ativo é o único que grava; jogadores mandam operações que passam por reduce().
import {normalizeCamp,SHELTER_DC,campOutcome} from "./camp.mjs";

// Posições em % sobre assets/camp-scene.webp (1334 × 741). x/y = peças, lx/ly = faixa com o nome.
export const STATIONS=Object.freeze({
  tent:{label:"Montando a barraca",x:24.1,y:34.0,lx:24.1,ly:39.0,roll:{skill:"sur"},toggle:"shelter"},
  cook:{label:"Cozinhando",x:43.0,y:40.8,lx:43.0,ly:45.9,roll:{tool:"cook",skill:"sur"},toggle:"cooking"},
  hunt:{label:"Caçando / Coletando",x:58.1,y:37.9,lx:58.1,ly:43.9,roll:{skill:"sur"}},
  story:{label:"Histórias na fogueira",x:38.7,y:57.0,lx:38.6,ly:62.3,roll:{skill:"prf"}},
  craft:{label:"Craftando",x:65.1,y:59.5,lx:65.1,ly:64.4},
  guard:{label:"Guardas",x:85.3,y:71.3,lx:87.2,ly:76.8,toggle:"watch"},
  sleep:{label:"Descanso / Dormindo",x:42.0,y:77.6,lx:39.0,ly:83.4},
  hide:{label:"Escondendo o acampamento",x:13.0,y:85.2,lx:12.9,ly:91.9,roll:{skill:"ste"}}
});
export const STORY_DC=12;
const environments=["safe","exposed","hostile"],phases=["camp","supplies","attack"];
const strings=v=>[...new Set(Array.isArray(v)?v.filter(x=>typeof x==="string"&&x):[])];
const total=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))?Math.max(-20,Math.min(99,Math.trunc(Number(v)))):null;
export const defaultScene=()=>({id:"",open:false,phase:"camp",environment:"safe",people:[],guests:[],places:[],alert:[],moves:0});
export function normalizeScene(raw){
  const s=raw&&typeof raw==="object"?raw:{},people=strings(s.people),guests=strings(s.guests).filter(u=>!people.includes(u)),seen=new Set();
  const places=(Array.isArray(s.places)?s.places:[]).flatMap(p=>{
    if(typeof p?.uuid!=="string"||!Object.hasOwn(STATIONS,p.station)||seen.has(p.uuid+"|"+p.station))return [];
    seen.add(p.uuid+"|"+p.station);
    return [{uuid:p.uuid,station:p.station,total:STATIONS[p.station].roll?total(p.total):null}];
  });
  return {id:typeof s.id==="string"?s.id:"",open:s.open===true,phase:phases.includes(s.phase)?s.phase:"camp",environment:environments.includes(s.environment)?s.environment:"safe",
    people,guests,places,alert:(Array.isArray(s.alert)?s.alert:[]).filter(a=>typeof a?.uuid==="string"&&total(a.total)!==null).map(a=>({uuid:a.uuid,total:total(a.total)})),moves:Math.max(0,Math.trunc(Number(s.moves)||0))};
}
export const stationDc=(station,environment)=>station==="cook"?10:station==="story"?STORY_DC:SHELTER_DC[environment]??SHELTER_DC.safe;
// Caça e coleta: 1 porção ao alcançar a CD e mais 1 a cada 5 pontos acima.
export const forageYield=(roll,dc)=>roll===null||roll<dc?0:1+Math.floor((roll-dc)/5);
const present=s=>new Set([...s.people,...s.guests]);
export const placesAt=(s,station)=>{const here=present(s);return s.places.filter(p=>p.station===station&&here.has(p.uuid));};

// Devolve {scene} ou {error}. ctx: {gm, owns(uuid), limit}
export function reduce(raw,op,{gm=false,owns=()=>false,limit=1}={}){
  const s=normalizeScene(raw),fail=error=>({scene:s,error}),ok=change=>({scene:normalizeScene({...s,...change})});
  const {type,uuid,station}=op??{};
  if(gm)switch(type){
    case "open":return ok({open:true,id:String(op.id),phase:"camp",environment:op.environment,people:op.people,places:[],alert:[],moves:0});
    case "close":return ok({open:false,phase:"camp",places:[],alert:[],moves:0});
    case "people":return ok({people:op.people});
    case "environment":return ok({environment:op.environment});
    case "phase":return ok({phase:op.phase,alert:[]});
    case "relocate":return ok({phase:"camp",places:[],alert:[],moves:s.moves+1});
    case "addGuest":return s.people.includes(uuid)?fail("known"):ok({guests:[...s.guests,uuid]});
    case "removeGuest":return ok({guests:s.guests.filter(u=>u!==uuid),places:s.places.filter(p=>p.uuid!==uuid)});
  }
  if(!["place","remove","roll","alert"].includes(type))return fail("denied");
  if(!s.open)return fail("closed");
  if(!present(s).has(uuid)||!(gm||s.people.includes(uuid)&&owns(uuid)))return fail("denied");
  const mine=s.places.filter(p=>p.uuid===uuid),at=mine.find(p=>p.station===station);
  if(type==="alert"){
    if(s.phase!=="attack"||!mine.some(p=>p.station==="guard")||total(op.total)===null||s.alert.some(a=>a.uuid===uuid))return fail("denied");
    return ok({alert:[...s.alert,{uuid,total:op.total}]});
  }
  if(s.phase!=="camp"&&!gm)return fail("paused");
  if(type==="roll"){
    if(!at||!STATIONS[station].roll||at.total!==null||total(op.total)===null)return fail("denied");
    return ok({places:s.places.map(p=>p===at?{...p,total:op.total}:p)});
  }
  const locked=p=>p&&p.total!==null&&!gm;
  if(type==="remove")return !at?fail("denied"):locked(at)?fail("locked"):ok({places:s.places.filter(p=>p!==at)});
  if(!Object.hasOwn(STATIONS,station))return fail("denied");
  if(at)return {scene:s};
  const from=mine.find(p=>p.station===op.from)??(limit<=1?mine[0]:undefined);
  if(locked(from))return fail("locked");
  if(!from&&mine.length>=limit)return fail("limit");
  return ok({places:[...s.places.filter(p=>p!==from),{uuid,station,total:null}]});
}

// Junta o que o mestre define (clima, tenda, lenha, escolta, pedidos) com o que o grupo fez na tela.
export function deriveCamp(rawCamp,rawScene){
  const camp=normalizeCamp(rawCamp),s=normalizeScene(rawScene),dc=k=>stationDc(k,s.environment);
  const best=k=>placesAt(s,k).filter(p=>p.total!==null).sort((a,b)=>b.total-a.total)[0]??null,who=k=>placesAt(s,k).map(p=>p.uuid);
  const tent=best("tent"),cook=best("cook"),hunt=best("hunt"),story=best("story"),hide=best("hide");
  return normalizeCamp({...camp,
    builder:tent?.uuid??"",shelter:tent?(camp.hasTent&&camp.hasFirewood?2:1):0,shelterRoll:tent?.total??0,
    cook:cook?.uuid??"",cookRoll:cook?.total??0,forager:hunt?.uuid??"",
    foraged:placesAt(s,"hunt").reduce((n,p)=>n+forageYield(p.total,dc("hunt")),0),
    watchers:who("guard"),sleepers:who("sleep"),storytellers:story&&story.total>=dc("story")?who("story"):[],hidden:!!hide&&hide.total>=dc("hide")});
}
export const campDeltaFor=(camp,environment,actorUuid,toggles,caps)=>campOutcome(camp,{environment,actorUuid,ate:true,toggles,caps}).delta;
