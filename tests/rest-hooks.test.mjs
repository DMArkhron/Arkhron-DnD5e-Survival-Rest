import assert from "node:assert/strict";
import test from "node:test";

test("rest hooks preserve GM requests and clear managed bonuses after native rests", async () => {
  const hooks = new Map();
  const settings = new Map();
  const renders = [];
  const module = {};
  globalThis.Hooks = {
    once: (name, hook) => hooks.set(name, hook),
    on: (name, hook) => hooks.set(name, hook)
  };
  globalThis.Handlebars = {registerHelper() {}};
  class ApplicationV2 {
    render() { renders.push(this); }
  }
  globalThis.foundry = {applications:{api:{
    ApplicationV2,
    HandlebarsApplicationMixin: base => base
  }}};
  globalThis.game = {
    system:{id:"dnd5e"}, user:{id:"gm",isGM:true}, users:{activeGM:{id:"gm"}},
    actors:[], scenes:[],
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
  const actor = {
    type:"character", isOwner:true, uuid:"Actor.character",
    effects:[
      {id:"meal",getFlag:(_id,key)=>key==="foodBonus"},
      {id:"another-module",getFlag:()=>undefined}
    ],
    async deleteEmbeddedDocuments(type, ids) { deleted.push([type,ids]); }
  };
  const request = {actorUuid:actor.uuid,id:"request"};
  const config = {request,advanceTime:false};
  assert.equal(hooks.get("dnd5e.preLongRest")(actor,config),false);
  assert.equal(renders[0].actor,actor);
  assert.equal(renders[0].restType,"long");
  assert.equal(renders[0].originalConfig,config);
  assert.equal(hooks.get("dnd5e.preShortRest")(actor,{dialog:false}),undefined);
  assert.equal(renders.length,1);
  hooks.get("dnd5e.restCompleted")(actor,{},{});
  assert.deepEqual(deleted,[["ActiveEffect",["meal"]]]);
});
