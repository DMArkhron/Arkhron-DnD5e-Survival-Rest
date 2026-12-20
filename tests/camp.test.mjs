import {test} from "node:test";
import assert from "node:assert/strict";
import {campOutcome,normalizeCamp,defaultCamp,shelterLevel,watchTurns,weatherFromRoll,cookTier} from "../scripts/camp.mjs";
import {calculateRest} from "../scripts/model.mjs";
const lines=(camp,opts)=>Object.fromEntries(campOutcome(camp,opts).lines.map(l=>[l.key,l.delta]));
test("the default camp changes nothing except a missing watch",()=>{
 const r=campOutcome(defaultCamp(),{});
 assert.deepEqual(r.lines.map(l=>l.key),["watch"]);
 assert.equal(r.delta,1);
});
test("weather table and shelter reduction",()=>{
 assert.deepEqual([1,3,4,5,6].map(weatherFromRoll),["mild","mild","uncomfortable","uncomfortable","severe"]);
 const full={weather:"severe",shelter:2,shelterRoll:15,hasTent:true,hasFirewood:true,watchers:["a"],escort:false};
 assert.equal(shelterLevel(full,"hostile"),2);
 assert.equal(lines({...full,weather:"severe"},{environment:"hostile",actorUuid:"b"}).weather,undefined);
 assert.equal(lines({...full,shelter:1},{environment:"hostile",actorUuid:"b"}).weather,1);
 assert.equal(lines({weather:"severe"},{}).weather,2);
});
test("failed rolls and missing gear downgrade the shelter",()=>{
 assert.equal(shelterLevel({shelter:2,shelterRoll:9,hasTent:true,hasFirewood:true},"safe"),0);
 assert.equal(shelterLevel({shelter:2,shelterRoll:10,hasTent:true,hasFirewood:false},"safe"),1);
 assert.equal(shelterLevel({shelter:1,shelterRoll:11},"exposed"),0);
 assert.equal(shelterLevel({shelter:1,shelterRoll:12},"exposed"),1);
});
test("the watcher does not get shelter comfort",()=>{
 const camp={shelter:2,shelterRoll:12,hasTent:true,hasFirewood:true,watchers:["guard"]};
 assert.equal(lines(camp,{actorUuid:"guard"}).comfort,undefined);
 assert.equal(lines(camp,{actorUuid:"other"}).comfort,-1);
});
test("cooking needs a cook, a fire and a diner who ate",()=>{
 assert.deepEqual([9,10,14,15].map(cookTier),["burnt","warm","warm","feast"]);
 const base={cook:"c",cookRoll:15,hasFirewood:true,watchers:["x","y","z","w"]};
 assert.equal(lines(base,{ate:true}).cooking,-2);
 assert.equal(lines(base,{ate:false}).cooking,undefined);
 assert.equal(lines({...base,hasFirewood:false},{ate:true}).cooking,undefined);
 assert.equal(lines({...base,cook:"",cookRoll:15},{ate:true}).cooking,undefined);
 assert.equal(lines({...base,cookRoll:12},{ate:true}).cooking,-1);
 assert.equal(lines({...base,cookRoll:5},{ate:true}).cooking,undefined);
});
test("watch coverage and escort",()=>{
 assert.equal(watchTurns({watchers:["a","b"]}),2);
 assert.equal(watchTurns({watchers:["a","b","c","d","e"]}),4);
 assert.equal(watchTurns({escort:true}),4);
 assert.equal(lines({},{environment:"safe"}).watch,1);
 assert.equal(lines({},{environment:"hostile"}).watch,2);
 assert.equal(lines({watchers:["a"]},{environment:"safe"}).watch,undefined);
 assert.equal(lines({watchers:["a"]},{environment:"hostile"}).watch,1);
 assert.equal(lines({watchers:["a","b","c","d"]},{environment:"hostile"}).watch,undefined);
 assert.equal(lines({escort:true},{}).escort,-1);
});
test("requests are limited to two per rest",()=>{
 assert.deepEqual({granted:2,refused:0},{granted:normalizeCamp({granted:5}).granted,refused:normalizeCamp({granted:5,refused:3}).refused});
 assert.equal(normalizeCamp({granted:1,refused:5}).refused,1);
 const r=lines({granted:1,refused:1,escort:true},{});
 assert.equal(r.granted,-1);assert.equal(r.refused,1);
});
test("caps limit reductions and increases independently",()=>{
 const good=campOutcome({shelter:2,shelterRoll:15,hasTent:true,hasFirewood:true,cook:"c",cookRoll:20,escort:true,granted:2},{actorUuid:"p"});
 assert.equal(good.reduction,6);assert.equal(good.delta,-3);assert.equal(good.capped,true);
 const bad=campOutcome({weather:"severe",refused:2},{environment:"hostile"});
 assert.equal(bad.increase,6);assert.equal(bad.delta,3);
 assert.equal(campOutcome({weather:"severe",refused:2},{environment:"hostile",caps:{increase:5}}).delta,5);
});
test("toggles switch every rule off independently",()=>{
 const camp={weather:"severe",refused:2};
 const off={weather:false,shelter:false,cooking:false,watch:false,requests:false};
 assert.equal(campOutcome(camp,{toggles:off}).delta,0);
 assert.equal(campOutcome(camp,{toggles:{...off,weather:true}}).delta,2);
});
test("hostile garbage input is normalized",()=>{
 const c=normalizeCamp({weather:"__proto__",shelter:"9",watchers:[1,"a","a"],escort:"yes",cookRoll:"x"});
 assert.equal(c.weather,"mild");assert.equal(c.shelter,2);assert.deepEqual(c.watchers,["a"]);assert.equal(c.escort,false);assert.equal(c.cookRoll,0);
 assert.deepEqual(normalizeCamp(null),defaultCamp());
});
test("camp delta flows into the stress calculation and stays clamped",()=>{
 assert.equal(calculateRest({stress:5,food:true,water:true,campDelta:-3}).after,1);
 assert.equal(calculateRest({stress:1,food:true,water:true,campDelta:-3}).after,0);
 assert.equal(calculateRest({stress:11,food:true,water:true,campDelta:3,environment:"hostile"}).after,12);
 assert.equal(calculateRest({stress:5,food:true,water:true}).after,calculateRest({stress:5,food:true,water:true,campDelta:0}).after);
});
test("design example: a good rest drops stress by three in total",()=>{
 const r=campOutcome({shelter:2,shelterRoll:12,hasTent:true,hasFirewood:true,cook:"c",cookRoll:12,watchers:["a","b","c","d"]},{actorUuid:"p"});
 assert.equal(r.delta,-2);
 assert.equal(calculateRest({stress:6,food:true,water:true,campDelta:r.delta}).delta,-3);
});
