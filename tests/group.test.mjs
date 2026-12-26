import assert from "node:assert/strict";
import test from "node:test";
import {autoPick,buildStock,clampPicks,distribute,pickTotal,stockKey,transfers} from "../scripts/group.mjs";

const item=(id,catalogId,quantity,extra={})=>({id,catalogId,quantity,name:catalogId,kind:"food",relief:1,...extra});

test("o estoque soma o mesmo alimento de todos os personagens", () => {
  const stock=buildStock([
    {uuid:"A",items:[item("a1","stew",2),item("a2","water",1,{kind:"water"})]},
    {uuid:"B",items:[item("b1","stew",1),item("b2","beer",3,{kind:"alcohol"})]}
  ]);
  assert.equal(stock.food.length,1);
  assert.equal(stock.food[0].quantity,3);
  assert.equal(stock.food[0].key,"c:stew");
  assert.deepEqual(stock.food[0].holders.map(h=>h.uuid),["A","B"]);
  assert.deepEqual(stock.drink.map(d=>d.key).sort(),["c:beer","c:water"]);
});

test("itens sem catálogo agrupam pelo nome e o filtro de bebida respeita só álcool", () => {
  assert.equal(stockKey({name:"  Pão Elfico "}),"n:pão elfico");
  const stock=buildStock([{uuid:"A",items:[item("x","",1,{name:"Pão"}),item("y","water",1,{kind:"water"}),item("z","beer",1,{kind:"alcohol"})]}],{drinkFilter:i=>i.kind==="alcohol"});
  assert.equal(stock.food.length,1);
  assert.deepEqual(stock.drink.map(d=>d.key),["c:beer"]);
});

const party=()=>buildStock([{uuid:"A",items:[item("a1","stew",2)]},{uuid:"B",items:[item("b1","bread",1,{relief:0})]},{uuid:"C",items:[]}]).food;

test("vários tipos são servidos juntos: primeiro o que cada um carrega, depois a sobra alheia", () => {
  const {served,missing}=distribute(party(),new Map([["c:stew",2],["c:bread",1]]),["A","B","C"]);
  assert.deepEqual(missing,[]);
  assert.deepEqual(["A","B","C"].map(u=>served.get(u).itemId),["a1","b1","a1"]);
  assert.equal(served.get("C").uuid,"A");
});

test("seleção incompleta lista quem ficou sem porção", () => {
  assert.deepEqual(distribute(party(),new Map([["c:stew",1]]),["A","B","C"]).missing,["B","C"]);
  assert.deepEqual(distribute([],new Map(),["A"]).missing,["A"]);
});

test("a seleção nunca passa do estoque nem do necessário", () => {
  assert.deepEqual([...clampPicks(party(),new Map([["c:stew",9],["c:bread",9],["c:nada",3]]),4)],[["c:stew",2],["c:bread",1]]);
  assert.equal(pickTotal(clampPicks(party(),new Map([["c:stew",2],["c:bread",1]]),2)),2);
});

test("a seleção automática respeita o que já foi escolhido e poupa o que alivia mais e o álcool", () => {
  assert.deepEqual([...autoPick(party(),new Map(),2)],[["c:bread",1],["c:stew",1]]);
  assert.deepEqual([...autoPick(party(),new Map([["c:stew",2]]),3)],[["c:stew",2],["c:bread",1]]);
  const drink=buildStock([{uuid:"A",items:[item("w","water",1,{kind:"water",relief:0}),item("b","beer",5,{kind:"alcohol",relief:0})]}]).drink;
  assert.deepEqual([...autoPick(drink,new Map(),3)],[["c:water",1],["c:beer",2]]);
});

test("transfers agrupa porções emprestadas por doador e item", () => {
  assert.deepEqual(transfers([{uuid:"A",itemId:"i"},{uuid:"A",itemId:"i"},{uuid:"B",itemId:"j"}]),[{uuid:"A",itemId:"i",count:2},{uuid:"B",itemId:"j",count:1}]);
});
