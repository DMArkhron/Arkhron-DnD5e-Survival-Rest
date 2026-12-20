import assert from "node:assert/strict";
import test from "node:test";

test("rest hooks preserve GM requests and clear managed bonuses after native long rests", async () => {
  const hooks = new Map();
  const settings = new Map();
  const renders = [];
  const emitted = [];
  const module = {};
  globalThis.Hooks = {
    once: (name, hook) => hooks.set(name, hook),
    on: (name, hook) => hooks.set(name, hook),
    callAll: (...args) => emitted.push(args)
  };
  globalThis.Handlebars = {registerHelper() {}};
  class ApplicationV2 {
    async render() { renders.push(this); this.rendered=true; this.element={querySelector:()=>({})}; }
    _onRender() {}
    async close() {}
  }
  globalThis.CONFIG = {DND5E:{skills:{itm:{label:"Intimidation"}}}};
  globalThis.foundry = {utils:{randomID:()=>"plan"},applications:{api:{
    ApplicationV2,
    HandlebarsApplicationMixin: base => base
  }}};
  globalThis.game = {
    system:{id:"dnd5e"}, user:{id:"gm",isGM:true}, users:{activeGM:{id:"gm"}},
    actors:[], scenes:[], time:{worldTime:50},
    release:{generation:14}, i18n:{localize:label=>label},
    modules:new Map([["arkhron-survival",module]]),
    settings:{
      get: (_id, key) => settings.get(key),
      register: (_id, key, config) => settings.set(key, config.default),
      registerMenu() {}
    }
  };
  await import("../scripts/main.mjs");
  hooks.get("init")();
  hooks.get("ready")();
  assert.equal(typeof module.api.openRest,"function");

  const deleted = [];
  const created = [];
  const flags = {stress:8};
  const provision = (id, meta) => ({
    id, name:id, img:"meal.webp", system:{quantity:2},
    getFlag:()=>({kind:"food",...meta})
  });
  const actor = {
    type:"character", isOwner:true, uuid:"Actor.character",
    getFlag:(_id,key)=>flags[key],
    async setFlag(_id,key,value){ flags[key]=value; },
    system:{attributes:{hp:{value:10,max:10}}},
    items:[provision("meal",{skill:"itm",bonus:2,power:"forca21",expiresAt:51}),provision("old",{expiresAt:50})],
    effects:[
      {id:"meal",getFlag:(_id,key)=>key==="foodBonus"},
      {id:"another-module",getFlag:()=>undefined}
    ],
    async deleteEmbeddedDocuments(type, ids) { deleted.push([type,ids]); },
    async createEmbeddedDocuments(_type, effects) { created.push(...effects); }
  };
  const group = {type:"group"};
  const native = {duration:60,advanceTime:false,dialog:false};
  assert.equal(hooks.get("dnd5e.preShortRest")(actor,native),undefined);
  assert.equal(native.duration,60);
  settings.set("grittyRealism",true);
  assert.equal(hooks.get("dnd5e.preShortRest")(actor,native),undefined);
  assert.deepEqual(native,{duration:1440,advanceTime:false,dialog:false});
  const groupConfig = {duration:480,advanceTime:true};
  assert.equal(hooks.get("dnd5e.preLongRest")(group,groupConfig),undefined);
  assert.deepEqual(groupConfig,{duration:10080,advanceTime:true});

  const request = {actorUuid:actor.uuid,id:"request"};
  const config = {request,advanceTime:false};
  assert.equal(hooks.get("dnd5e.preLongRest")(actor,config),false);
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(renders[0].actor,actor);
  assert.equal(renders[0].restType,"long");
  assert.equal(renders[0].originalConfig,config);
  assert.equal(hooks.get("dnd5e.preShortRest")(actor,{dialog:false}),undefined);
  assert.equal(renders.length,1);
  hooks.get("dnd5e.restCompleted")(actor,{type:"short"},{});
  assert.deepEqual(deleted,[]);
  hooks.get("dnd5e.restCompleted")(actor,{type:"long"},{});
  assert.deepEqual(deleted,[["ActiveEffect",["meal"]]]);
  assert.deepEqual(await module.api.relieveStress(actor,2),{before:8,after:6});
  assert.equal(module.api.getStress(actor),6);
  assert.equal(await module.api.relieveStress({...actor,isOwner:false},2),null);
  assert.deepEqual(await module.api.relieveStress(actor,10),{before:6,after:0});
  const panel = renders[0];
  assert.deepEqual((await panel._prepareContext()).foods.map(food=>food.id),["meal"]);

  const listeners = new Map();
  const field = {};
  const form = {
    elements:{water:{value:"supplied"},food:{value:"meal"},foodExempt:{},waterExempt:{},environment:{value:"safe"}},
    addEventListener:(event,listener)=>listeners.set(event,listener),
    querySelector:()=>field,
    querySelectorAll:()=>[]
  };
  field.closest=()=>field;
  panel.element={querySelector:()=>form};
  panel._onRender();
  actor.initiateRest=async restConfig=>{
    const result={type:"long",updateItems:[]};
    assert.equal(restConfig.request,request);
    assert.equal(hooks.get("dnd5e.preLongRest")(actor,restConfig),undefined);
    assert.equal(restConfig.duration,10080);
    assert.equal(restConfig.advanceTime,false);
    hooks.get("dnd5e.preRestCompleted")(actor,result,restConfig);
    assert.deepEqual(result.updateItems,[{_id:"meal","system.quantity":1}]);
    hooks.get("dnd5e.restCompleted")(actor,result,restConfig);
    hooks.get("dnd5e.restCompleted")(actor,result,restConfig);
  };
  panel.step="confirm";
  await listeners.get("submit")({preventDefault(){}});
  assert.equal(emitted.length,1);
  assert.equal(emitted[0][0],"arkhron-survival.provisionsConsumed");
  assert.equal(emitted[0][1],actor);
  assert.equal(emitted[0][2].food.power,"forca21");
  assert.equal(emitted[0][2].water,null);
  assert.equal(emitted[0][2].type,"long");
  assert.ok(created.some(effect=>effect.system?.changes.some(change=>change.key==="system.skills.itm.bonuses.check"&&change.value==="+2")));
  actor.initiateRest=async()=>{};
  await listeners.get("submit")({preventDefault(){}});
  assert.equal(emitted.length,1);
});
