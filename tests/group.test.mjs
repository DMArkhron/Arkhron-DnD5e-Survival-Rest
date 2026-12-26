import assert from "node:assert/strict";
import test from "node:test";
import {allocate,buildStock,stockKey,transfers} from "../scripts/group.mjs";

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

test("cada pessoa usa a própria porção e quem não tem recebe de quem tem sobra", () => {
  const stack=buildStock([{uuid:"A",items:[item("a1","stew",2)]},{uuid:"B",items:[item("b1","stew",1)]},{uuid:"C",items:[]}]).food[0];
  const result=allocate(stack,[{uuid:"A"},{uuid:"B"},{uuid:"C"}]);
  assert.equal(result.ok,true);
  assert.deepEqual(result.served.get("A"),{uuid:"A",itemId:"a1"});
  assert.deepEqual(result.served.get("B"),{uuid:"B",itemId:"b1"});
  assert.deepEqual(result.served.get("C"),{uuid:"A",itemId:"a1"});
  const borrowed=[...result.served].filter(([who,s])=>s.uuid!==who).map(([,s])=>s);
  assert.deepEqual(transfers(borrowed),[{uuid:"A",itemId:"a1",count:1}]);
});

test("estoque insuficiente falha e lista quem ficou sem porção", () => {
  const stack=buildStock([{uuid:"A",items:[item("a1","stew",1)]}]).food[0];
  const result=allocate(stack,[{uuid:"A"},{uuid:"B"},{uuid:"C"}]);
  assert.equal(result.ok,false);
  assert.deepEqual(result.missing,["B","C"]);
});

test("consumidores opcionais só recebem o que sobra e nunca fazem o estoque falhar", () => {
  const stack=buildStock([{uuid:"A",items:[item("a1","beer",2,{kind:"alcohol"})]}]).drink[0];
  const result=allocate(stack,[{uuid:"A",optional:true},{uuid:"B"},{uuid:"C",optional:true}]);
  assert.equal(result.ok,true);
  assert.ok(result.served.has("B"));
  assert.equal(result.served.size,2);
  assert.equal(allocate(undefined,[{uuid:"A",optional:true}]).ok,true);
  assert.equal(allocate(undefined,[{uuid:"A"}]).ok,false);
});

test("transfers agrupa porções emprestadas por doador e item", () => {
  assert.deepEqual(transfers([{uuid:"A",itemId:"i"},{uuid:"A",itemId:"i"},{uuid:"B",itemId:"j"}]),[{uuid:"A",itemId:"i",count:2},{uuid:"B",itemId:"j",count:1}]);
});
