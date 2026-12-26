// Descanso em grupo (estilo Baldur's Gate 3): o estoque de provisões é coletivo
// e o mestre faz uma única escolha de comida e de bebida para todos.
export const stockKey=item=>item?.catalogId?"c:"+item.catalogId:"n:"+String(item?.name??"").trim().toLowerCase();

// entries: [{uuid, items}] onde items vêm de inventory(actor).
// Agrupa por comida / bebida e soma as quantidades de todos os personagens.
export function buildStock(entries,{drinkFilter=()=>true}={}){
  const food=new Map(),drink=new Map();
  for(const {uuid,items} of entries)for(const item of items){
    const target=item.kind==="food"?food:drinkFilter(item)?drink:null;
    if(!target)continue;
    const key=stockKey(item);
    let stack=target.get(key);
    if(!stack){stack={...item,id:key,key,quantity:0,holders:[]};delete stack.expiresAt;target.set(key,stack);}
    stack.quantity+=item.quantity;
    stack.holders.push({uuid,itemId:item.id,quantity:item.quantity});
  }
  const sort=map=>[...map.values()].sort((a,b)=>String(a.name).localeCompare(String(b.name)));
  return {food:sort(food),drink:sort(drink)};
}

// consumers: [{uuid, optional}] — uma porção por pessoa. Cada um usa primeiro o que
// carrega; quem não tem recebe de quem tem sobra. Obrigatórios vêm antes dos opcionais.
export function allocate(stack,consumers){
  const left=new Map();
  for(const h of stack?.holders??[]){
    const list=left.get(h.uuid)??[];list.push({itemId:h.itemId,quantity:h.quantity});left.set(h.uuid,list);
  }
  const take=uuid=>{
    for(const entry of left.get(uuid)??[])if(entry.quantity>0){entry.quantity-=1;return entry.itemId;}
    return null;
  };
  const remaining=uuid=>(left.get(uuid)??[]).reduce((n,e)=>n+e.quantity,0);
  const order=[...consumers.filter(c=>!c.optional),...consumers.filter(c=>c.optional)];
  const served=new Map();
  for(const c of order){const itemId=take(c.uuid);if(itemId)served.set(c.uuid,{uuid:c.uuid,itemId});}
  for(const c of order){
    if(served.has(c.uuid))continue;
    const donors=[...left.keys()].filter(u=>remaining(u)>0).sort((a,b)=>remaining(b)-remaining(a));
    if(!donors.length)continue;
    const uuid=donors[0],itemId=take(uuid);
    served.set(c.uuid,{uuid,itemId});
  }
  const missing=consumers.filter(c=>!c.optional&&!served.has(c.uuid)).map(c=>c.uuid);
  return {ok:missing.length===0,missing,served};
}

// Agrupa as porções emprestadas por doador para consumir depois do descanso.
export function transfers(list){
  const map=new Map();
  for(const {uuid,itemId} of list){
    const key=uuid+"|"+itemId;
    map.set(key,{uuid,itemId,count:(map.get(key)?.count??0)+1});
  }
  return [...map.values()];
}

export function stockTotal(stack){return stack?.quantity??0;}
