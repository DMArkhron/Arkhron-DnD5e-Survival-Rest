// Descanso em grupo (estilo Baldur's Gate 3): o estoque de provisões é coletivo
// e o mestre monta a refeição de todos combinando vários tipos de comida e bebida.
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

// Ajusta a seleção ({chave: porções}) ao que existe no estoque e ao que o grupo precisa.
export function clampPicks(stacks,picks,need){
  const out=new Map();let room=Math.max(0,need);
  for(const [key,count] of picks){
    const n=Math.min(Math.max(0,Math.trunc(Number(count)||0)),stacks.find(s=>s.key===key)?.quantity??0,room);
    if(n>0){out.set(key,n);room-=n;}
  }
  return out;
}
export const pickTotal=picks=>[...picks.values()].reduce((n,v)=>n+v,0);

// Completa a seleção gastando primeiro o mais simples: sem álcool, menor alívio, maior estoque.
export function autoPick(stacks,picks,need){
  const out=clampPicks(stacks,picks,need);let room=Math.max(0,need)-pickTotal(out);
  const rank=s=>[s.kind==="alcohol"?1:0,Number(s.relief)||0,-s.quantity];
  const order=[...stacks].sort((a,b)=>{const x=rank(a),y=rank(b);return x[0]-y[0]||x[1]-y[1]||x[2]-y[2];});
  for(const s of order){
    const n=Math.min(room,s.quantity-(out.get(s.key)??0));
    if(n>0){out.set(s.key,(out.get(s.key)??0)+n);room-=n;}
  }
  return out;
}

// Distribui as porções escolhidas, uma por pessoa: primeiro quem carrega um dos tipos
// escolhidos, depois os demais, a partir de quem tem mais sobra. missing = quem ficou sem.
export function distribute(stacks,picks,consumers){
  const pools=[...clampPicks(stacks,picks,consumers.length)].map(([key,left])=>{
    const stack=stacks.find(s=>s.key===key);
    return {stack,left,holders:stack.holders.map(h=>({...h}))};
  });
  const served=new Map();
  const take=(who,pool,holder)=>{holder.quantity-=1;pool.left-=1;served.set(who,{uuid:holder.uuid,itemId:holder.itemId,stack:pool.stack});};
  for(const who of consumers)for(const pool of pools){
    const own=pool.left>0&&pool.holders.find(h=>h.uuid===who&&h.quantity>0);
    if(own){take(who,pool,own);break;}
  }
  for(const who of consumers){
    if(served.has(who))continue;
    const pool=pools.find(x=>x.left>0);
    if(!pool)break;
    take(who,pool,pool.holders.filter(h=>h.quantity>0).sort((a,b)=>b.quantity-a.quantity)[0]);
  }
  return {served,missing:consumers.filter(u=>!served.has(u))};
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
