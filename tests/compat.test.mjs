import assert from "node:assert/strict";
import test from "node:test";
import {effectData} from "../scripts/compat.mjs";

const changes = [
  {key:"system.bonuses.abilities.skill",type:"add",value:"1"},
  {key:"system.attributes.movement.walk",type:"multiply",value:"0.5"}
];

test("V13 writes numeric modes and a duration in seconds", () => {
  globalThis.game = {release:{generation:13}};
  globalThis.CONST = {ACTIVE_EFFECT_MODES:{ADD:2,MULTIPLY:1}};
  const effect = effectData({name:"Survival",changes,seconds:28800});
  assert.deepEqual(effect.changes.map(change => change.mode),[2,1]);
  assert.ok(effect.changes.every(change => !Object.hasOwn(change,"type")));
  assert.deepEqual(effect.duration,{seconds:28800});
  assert.equal(effect.system,undefined);
});

test("V14 writes typed changes and never reads legacy effect modes", () => {
  globalThis.game = {release:{generation:14}};
  delete globalThis.CONST;
  const effect = effectData({name:"Survival",changes,seconds:28800});
  assert.deepEqual(effect.system.changes,changes);
  assert.deepEqual(effect.duration,{value:28800,units:"seconds"});
  assert.equal(effect.changes,undefined);
  assert.equal(effectData({name:"Stage",changes}).duration,undefined);
});
