import {stageName} from "./model.mjs";
const add=(key,value)=>({key,value:String(value),type:"add",priority:20});
const skill=(id,value)=>add("system.skills."+id+".bonuses.check",value);
const movement=["walk","fly","swim","climb","burrow"].map(id=>({key:"system.attributes.movement."+id,value:"0.5",type:"multiply",priority:30}));
export function stageEffects(stress,intoxication,{stressEnabled=true,intoxEnabled=true}={}){
  const effects=[];
  const stressLevel=Math.min(3,Math.max(0,Math.floor(stress/4)));
  if(stressEnabled&&stressLevel){
    const changes=[add("system.bonuses.abilities.check",-stressLevel)];
    if(stressLevel>=2)changes.push(add("system.bonuses.abilities.save",-stressLevel));
    if(stressLevel>=3)for(const type of ["mwak","rwak","msak","rsak"])changes.push(add("system.bonuses."+type+".attack",-stressLevel));
    effects.push({id:"stress-"+stressLevel*4,name:stageName("stress",stressLevel*4),changes,statuses:[],kind:"stress"});
  }
  if(intoxEnabled){
    const tiers=[
      [4,[skill("per",2),skill("prf",2)],[]],
      [8,[skill("itm",2),skill("prc",-2),skill("ins",-2)],[]],
      [12,[add("system.abilities.dex.check.roll.mode",-1),add("system.abilities.wis.check.roll.mode",-1)],[]],
      [16,movement,["poisoned"]],
      [20,[],["unconscious","incapacitated","prone"]]
    ];
    for(const [threshold,changes,statuses] of tiers)if(intoxication>=threshold)effects.push({id:"intox-"+threshold,name:stageName("intoxication",threshold),changes,statuses,kind:"intoxication"});
  }
  return effects;
}
