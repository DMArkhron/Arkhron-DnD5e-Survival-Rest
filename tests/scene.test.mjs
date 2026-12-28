import assert from "node:assert/strict";
import test from "node:test";
import {campOutcome,defaultCamp} from "../scripts/camp.mjs";
import {defaultScene,deriveCamp,forageYield,normalizeScene,reduce} from "../scripts/scene.mjs";

const GM={gm:true,limit:1},ana={owns:u=>u==="A",limit:1};
const run=(scene,...ops)=>ops.reduce((s,[op,ctx=GM])=>{const r=reduce(s,op,ctx);assert.equal(r.error,undefined,JSON.stringify(op));return r.scene;},scene);
const open=run(defaultScene(),[{type:"open",id:"x",environment:"exposed",people:["A","B"]}]);

test("jogador só move o próprio personagem e nunca usa comandos do mestre",()=>{
  assert.equal(run(open,[{type:"place",uuid:"A",station:"cook"},ana]).places[0].station,"cook");
  assert.equal(reduce(open,{type:"place",uuid:"B",station:"cook"},ana).error,"denied");
  for(const type of ["open","close","people","phase","relocate","addGuest","environment"])assert.equal(reduce(open,{type,uuid:"A"},ana).error,"denied",type);
  assert.equal(reduce(open,{type:"place",uuid:"A",station:"toString"},ana).error,"denied");
  assert.equal(reduce(defaultScene(),{type:"place",uuid:"A",station:"cook"},ana).error,"closed");
});
test("com limite 1 o personagem troca de lugar; depois do teste, só o mestre o move",()=>{
  let s=run(open,[{type:"place",uuid:"A",station:"cook"},ana],[{type:"place",uuid:"A",station:"hunt"},ana]);
  assert.deepEqual(s.places.map(p=>p.station),["hunt"]);
  s=run(s,[{type:"roll",uuid:"A",station:"hunt",total:17},ana]);
  assert.equal(reduce(s,{type:"roll",uuid:"A",station:"hunt",total:25},ana).error,"denied");
  assert.equal(reduce(s,{type:"place",uuid:"A",station:"sleep"},ana).error,"locked");
  assert.equal(reduce(s,{type:"remove",uuid:"A",station:"hunt"},ana).error,"locked");
  assert.equal(run(s,[{type:"place",uuid:"A",station:"sleep"}]).places[0].total,null);
});
test("o limite de atividades definido pelo mestre é respeitado",()=>{
  const two={...ana,limit:2},s=run(open,[{type:"place",uuid:"A",station:"cook"},two],[{type:"place",uuid:"A",station:"guard"},two]);
  assert.equal(s.places.length,2);
  assert.equal(reduce(s,{type:"place",uuid:"A",station:"sleep"},two).error,"limit");
  assert.deepEqual(run(s,[{type:"place",uuid:"A",station:"sleep",from:"guard"},two]).places.map(p=>p.station),["cook","sleep"]);
});
test("ataque pausa as atividades e só guardas rolam Percepção",()=>{
  const s=run(open,[{type:"place",uuid:"A",station:"guard"},ana],[{type:"phase",phase:"attack"}]);
  assert.equal(reduce(s,{type:"place",uuid:"A",station:"sleep"},ana).error,"paused");
  assert.deepEqual(run(s,[{type:"alert",uuid:"A",total:14},ana]).alert,[{uuid:"A",total:14}]);
  assert.equal(reduce(s,{type:"alert",uuid:"B",total:14},GM).error,"denied");
});
test("realocar limpa atividades e mantém os aliados",()=>{
  const s=run(open,[{type:"addGuest",uuid:"N"}],[{type:"place",uuid:"N",station:"guard"}],[{type:"relocate"}]);
  assert.deepEqual([s.guests,s.places,s.moves],[["N"],[],1]);
  assert.equal(reduce(s,{type:"place",uuid:"N",station:"guard"},{owns:()=>true,limit:1}).error,"denied");
});
test("as atividades viram regras do acampamento",()=>{
  const place=(uuid,station,total=null)=>({uuid,station,total});
  const scene=normalizeScene({...open,people:["A","B","C","D"],guests:["N"],places:[place("A","tent",13),place("B","cook",16),place("C","hunt",18),place("D","sleep"),place("N","guard"),place("B","story",12),place("D","hide",12),place("fora","guard")]});
  const camp=deriveCamp({...defaultCamp(),hasTent:true,hasFirewood:true},scene);
  assert.deepEqual([camp.shelter,camp.shelterRoll,camp.cook,camp.cookRoll,camp.foraged,camp.watchers,camp.sleepers,camp.storytellers,camp.hidden],[2,13,"B",16,2,["N"],["D"],["B"],true]);
  const keys=u=>campOutcome(camp,{environment:"exposed",actorUuid:u}).lines.map(l=>l.key);
  assert.ok(keys("D").includes("sleep")&&!keys("A").includes("sleep"));
  assert.ok(keys("B").includes("story")&&keys("A").includes("hidden"));
  assert.ok(!campOutcome(camp,{environment:"safe",actorUuid:"A"}).lines.some(l=>l.key==="hidden"));
});
test("caça: nada abaixo da CD, 1 porção na CD e +1 a cada 5",()=>assert.deepEqual([11,12,16,17,22,null].map(r=>forageYield(r,12)),[0,1,1,2,3,0]));
