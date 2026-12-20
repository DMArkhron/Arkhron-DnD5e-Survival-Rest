export const ENVIRONMENTS=Object.freeze({safe:0,exposed:1,hostile:2});
const integer=(v,defaultValue=0)=>Number.isFinite(Number(v))?Math.trunc(Number(v)):defaultValue;
const cap=(v,min,max)=>Math.min(max,Math.max(min,v));
export const INTOX_CAP=20;
export const STAGES={stress:["Estável","Tenso","Abalado","Colapso"],intoxication:["Sóbrio","Eufórico","Alcoolizado","Embriagado","Intoxicado","Coma alcoólico"]};
export function stageIndex(kind,value){return Math.min(STAGES[kind].length-1,Math.max(0,Math.floor(integer(value)/4)));}
export function stageName(kind,value){return STAGES[kind][stageIndex(kind,value)];}
export function stageMarks(max){return Array.from({length:Math.max(0,Math.ceil(max/4)-1)},(_,i)=>(i+1)*4);}
export const INTOX_RECOVERY={short:3,long:9};
export function restRuleState(type,{nutritionEnabled=true,stressEnabled=true,intoxEnabled=true,shortSupplies=false,stressShort=false}={}){
 return {needs:nutritionEnabled&&(type==="long"||shortSupplies),track:stressEnabled&&(type==="long"||stressShort),alcohol:intoxEnabled};
}
// A long rest stands in for one day's provisions; the GM decides whether to automate exhaustion.
export function nutritionOutcome(previous,food,water,{daily=true,automatic=false}={}){
 const days=Math.max(0,integer(previous));
 const missed=daily?(food?0:days+1):days;
 return {missed,food,water,gain:daily&&automatic?(missed>=5?1:0)+(water?0:1):0,blocksRecovery:daily&&automatic&&(!water||missed>=5)};
}
export const PROVISIONS=[
 ["ration","Ração de viagem","food",0,0,5,"sp",2,"phb",true],["bread","Pão","food",0,0,2,"cp",1,"phb"],["cheese","Queijo","food",0,0,1,"sp",0.5,"phb"],["meat","Carne seca","food",0,0,2,"sp",0.5],["stew","Ensopado","food",1,0,3,"sp",1],
 ["meal-squalid","Refeição miserável","food",0,0,1,"cp",0.5,"phb"],["meal-poor","Refeição pobre","food",0,0,2,"cp",0.75,"phb"],["meal-modest","Refeição modesta","food",1,0,1,"sp",1,"phb"],["meal-comfortable","Refeição confortável","food",2,0,2,"sp",1.25,"phb"],["meal-wealthy","Refeição rica","food",3,0,3,"sp",1.5,"phb"],["meal-aristocratic","Refeição aristocrática","food",4,0,6,"sp",2,"phb"],
 ["water","Água potável","water",0,0,1,"cp",1],["waterskin","Odre cheio","water",0,0,2,"sp",5,"phb",true],["tea","Chá","water",1,0,5,"cp",0.5],["beer","Cerveja","alcohol",1,1,4,"cp",1,"phb"],["wine","Vinho","alcohol",2,2,2,"sp",2,"phb"],["spirits","Destilado","alcohol",3,3,5,"sp",1],["fine-wine","Vinho nobre","alcohol",4,4,10,"gp",2,"phb"],["aged-spirit","Destilado envelhecido","alcohol",5,5,15,"gp",1],
 ["moonwine","Vinho Lunar Élfico","alcohol",4,4,12,"gp",1],["firewhisky","Uísque de Brasa Anão","alcohol",5,6,20,"gp",1],["orcbrew","Sangue de Guerra Orc","alcohol",2,3,5,"sp",1],["honeymead","Hidromel Dourado Halfling","alcohol",3,3,2,"gp",1],["dragonliqueur","Licor Rubro Dracônico","alcohol",6,7,30,"gp",1],
 ["startart","Torta de Frutas Estelares","food",2,0,4,"gp",0.5,"arkhron",false,"prc",2],["mountainpie","Torta de Cogumelos da Montanha","food",2,0,3,"gp",1,"arkhron",false,"ath",2],["orcskewers","Espetinhos de Carne Defumada Orc","food",1,0,2,"gp",1,"arkhron",false,"itm",2],["herbcake","Bolo de Mel e Ervas Halfling","food",2,0,4,"gp",0.5,"arkhron",false,"per",2],["dewberries","Bagas de Orvalho Feérico","food",3,0,6,"gp",0.5,"arkhron",false,"ste",2]
];
export const CANTEEN_CAP=4;
export const CANTEEN_ID="canteen";
export function catalogData(id){const entry=PROVISIONS.find(p=>p[0]===id);if(!entry)return null;const [catalogId,name,kind,relief,intoxication,value,denomination,weight,source="arkhron",officialWeight=false,skill="",bonus=0]=entry;return {name,provision:{catalogId,kind,relief,intoxication,source,officialWeight,skill,bonus},price:{value,denomination},weight:{value:weight,units:"lb"},img:"modules/arkhron-survival/assets/"+catalogId+".webp"};}
export function canFillCanteen(existing,quantity,kind,id){return ["water","alcohol"].includes(kind)&&id!=="waterskin"&&Number.isInteger(quantity)&&quantity>=0&&existing+quantity<=CANTEEN_CAP;}
export function intoxAfter(before,added=0,recovery=0){return cap(Math.max(0,cap(integer(before),0,INTOX_CAP)-Math.max(0,integer(recovery)))+Math.max(0,integer(added)),0,INTOX_CAP);}
export function calculateRest({stress=0,food=false,water=false,foodExempt=false,waterExempt=false,environment="safe",track=true,relief=1,bonusRelief=0,campDelta=0,stressCap=12,threshold=0}={}){
  const max=cap(integer(stressCap,12),1,99),before=cap(integer(stress),0,max);
  const hungry=!food&&!foodExempt,thirsty=!water&&!waterExempt,risk=ENVIRONMENTS[environment]??0;
  const delta=(hungry?1:0)+(thirsty?1:0)+risk-(!hungry&&!thirsty&&!risk?Math.max(0,integer(relief)):0)-Math.max(0,integer(bonusRelief))+integer(campDelta);
  const after=track?cap(before+delta,0,max):before;
  const t=Math.max(0,integer(threshold));
  return {before,after,delta:after-before,hungry,thirsty,risk,exhaustionGain:t&&track?Math.max(0,Math.floor(after/t)-Math.floor(before/t)):0};
}
export function planConsumption(selections,items){
  const counts=new Map();
  for(const id of selections){if(id&&id!=="none"&&id!=="supplied")counts.set(id,(counts.get(id)??0)+1);}
  const updates=[];
  for(const [id,count] of counts){
    const item=items.find(i=>i.id===id);
    const qty=Number(item?.quantity);
    if(!item||!Number.isFinite(qty)||qty<count)return {ok:false,updates:[]};
    updates.push({_id:id,"system.quantity":qty-count});
  }
  return {ok:true,updates};
}
export function mergeItemUpdates(existing,consumption){
  const list=existing.map(x=>({...x}));
  for(const update of consumption){
    const prior=list.find(x=>x._id===update._id);
    if(prior){
      const nested=prior.system?.quantity;
      if(nested!==undefined||Object.hasOwn(prior,"system.quantity"))return null;
      Object.assign(prior,update);
    }else list.push({...update});
  }
  return list;
}
