import assert from "node:assert/strict";
import test from "node:test";

test("o mestre descansa o grupo todo com um estoque coletivo e jogadores não abrem o descanso", async () => {
  const hooks=new Map(),settings=new Map(),renders=[],emitted=[],warnings=[];
  const module={};
  globalThis.Hooks={once:(n,h)=>hooks.set(n,h),on:(n,h)=>hooks.set(n,h),callAll:(...a)=>emitted.push(a)};
  globalThis.Handlebars={registerHelper(){}};
  class ApplicationV2{async render(){renders.push(this);this.rendered=true;this.element={querySelector:()=>({})};}_onRender(){}async close(){this.closed=true;}}
  globalThis.CONFIG={DND5E:{skills:{}}};
  let counter=0;
  globalThis.foundry={utils:{randomID:()=>"k"+(counter++)},applications:{api:{ApplicationV2,HandlebarsApplicationMixin:b=>b}}};
  globalThis.ui={notifications:{warn:m=>warnings.push(m),info:m=>warnings.push(m),error:m=>warnings.push(m)}};
  const mk=(id,stew)=>{
    const flags={stress:6},items=stew?[{id:id+"-stew",name:"Ensopado",img:"s.webp",system:{quantity:stew},getFlag:()=>({kind:"food",catalogId:"stew",relief:1}),update(d){this.system.quantity=d["system.quantity"];}}]:[];
    const actor={type:"character",isOwner:true,hasPlayerOwner:true,uuid:"Actor."+id,name:id,img:"x.webp",flags,items,effects:[],
      getFlag:(_i,k)=>flags[k],async setFlag(_i,k,v){flags[k]=v;},system:{attributes:{hp:{value:5,max:10},exhaustion:0}},
      async deleteEmbeddedDocuments(){},async createEmbeddedDocuments(){},async updateEmbeddedDocuments(){}};
    return actor;
  };
  const A=mk("A",2),B=mk("B",1),C=mk("C",0);
  const actors=[A,B,C];
  globalThis.fromUuid=async u=>actors.find(a=>a.uuid===u);
  globalThis.game={system:{id:"dnd5e"},user:{id:"gm",isGM:true},users:{activeGM:{id:"gm"}},actors,scenes:[],time:{worldTime:0},release:{generation:14},i18n:{localize:l=>l},
    modules:new Map([["arkhron-survival",module]]),settings:{get:(_i,k)=>settings.get(k),register:(_i,k,c)=>settings.set(k,c.default),registerMenu(){}}};
  await import("../scripts/main.mjs");
  hooks.get("init")();hooks.get("ready")();

  assert.equal(hooks.get("dnd5e.preLongRest")(A,{}),false);
  await new Promise(r=>setTimeout(r,0));
  const panel=renders[0];
  assert.equal(panel.group,true);
  const ctx=await panel._prepareContext();
  assert.equal(ctx.group,true);
  assert.deepEqual(ctx.participants.map(p=>p.name),["A","B","C"]);
  assert.equal(ctx.foods.length,1);
  assert.equal(ctx.foods[0].quantity,3);

  const listeners=new Map(),field={};
  field.closest=()=>field;
  const form={
    elements:{environment:{value:"safe"},restType:{value:"long"}},
    addEventListener:(e,l)=>listeners.set(e,l),querySelector:()=>field,
    querySelectorAll:sel=>sel.includes("groupMember")?actors.map(a=>({value:a.uuid})):[]
  };
  panel.element={querySelector:()=>form};
  panel._onRender();
  A.initiateRest=B.initiateRest=C.initiateRest=null;
  for(const actor of actors)actor.initiateRest=async cfg=>{
    const result={type:"long",updateItems:[],updateData:{}};
    assert.equal(cfg.dialog,false);
    assert.equal(hooks.get("dnd5e.preLongRest")(actor,cfg),undefined);
    hooks.get("dnd5e.preRestCompleted")(actor,result,cfg);
    for(const u of result.updateItems){const it=actor.items.find(i=>i.id===u._id);it.system.quantity=u["system.quantity"];}
    for(const [k,v] of Object.entries(result.updateData))if(k.startsWith("flags.arkhron-survival."))actor.flags[k.split(".").pop()]=v;
    hooks.get("dnd5e.restCompleted")(actor,result,cfg);
  };
  panel.picks.food.items=new Map([["c:stew",3]]);
  panel.picks.water.external=true;
  panel.step="confirm";
  await listeners.get("submit")({preventDefault(){}});
  assert.equal(panel.closed,true);
  // Todos comeram: 3 porções saíram do estoque (2 + 1 + 0 → 0 + 0 + 0 restantes).
  assert.equal(A.items[0].system.quantity+B.items[0].system.quantity,0);
  // Cada um recuperou o alívio da comida; sem comida e sem bebida o estresse subiria.
  assert.equal(new Set(actors.map(a=>a.flags.stress)).size,1);
  assert.ok(actors.every(a=>a.flags.stress<6));
  assert.ok(emitted.some(e=>e[0]==="arkhron-survival.groupRestCompleted"&&e[1].length===3&&e[2].food[0].quantity===3));
  assert.equal(emitted.filter(e=>e[0]==="arkhron-survival.provisionsConsumed").length,3);

  // Jogador não abre o descanso longo quando o grupo é conduzido pelo mestre.
  game.user={id:"p",isGM:false};
  assert.equal(hooks.get("dnd5e.preLongRest")(A,{}),false);
  assert.equal(renders.length,1);
  assert.ok(warnings.length>=1);
  // Descanso curto continua individual.
  assert.equal(hooks.get("dnd5e.preShortRest")(A,{dialog:false}),undefined);
});
