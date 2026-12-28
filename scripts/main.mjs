import {LANGUAGES,translate} from "./i18n.mjs";
import {categoryLabel} from "./descriptions.mjs";
import {effectData} from "./compat.mjs";
import {stageEffects} from "./stages.mjs";
import {languageCatalog,catalogIdentity} from "./compendium.mjs";
import {SETTINGS_GROUPS,settingText,settingHint} from "./settings.mjs";
import {buildStock,clampPicks,pickTotal,autoPick,distribute,transfers} from "./group.mjs";
import {campOutcome,normalizeCamp,defaultCamp,watchTurns,WATCH_TURNS,MAX_REQUESTS} from "./camp.mjs";
import {defaultScene} from "./scene.mjs";
import {createCampScreen} from "./camp-screen.mjs";
import {ENVIRONMENTS,calculateRest,planConsumption,mergeItemUpdates,INTOX_CAP,intoxAfter,catalogData,CANTEEN_ID,canFillCanteen,stageIndex,stageName,INTOX_RECOVERY,nutritionOutcome,restRuleState} from "./model.mjs";
const EFFECT_REVISION=1;
const ID="arkhron-survival",MARK="arkhronSurvivalRest",plans=new Map(),busy=new Set();
const {ApplicationV2,HandlebarsApplicationMixin}=foundry.applications.api;
const Base=HandlebarsApplicationMixin(ApplicationV2);
const get=k=>game.settings.get(ID,k),tr=k=>translate(k,get("language"));
const stressLimit=()=>Math.min(30,Math.max(12,Number(get("stressCap"))||12));
const valid=a=>a?.type==="character"&&a.isOwner;
const stats=a=>({stress:Number(a.getFlag(ID,"stress")??0),intoxication:intoxAfter(a.getFlag(ID,"intoxication")),foodExempt:!!a.getFlag(ID,"foodExempt"),waterExempt:!!a.getFlag(ID,"waterExempt")});
const campToggles=()=>({weather:get("campWeather"),shelter:get("campShelter"),cooking:get("campCooking"),watch:get("campWatch"),requests:get("campRequests")});
const campCaps=()=>({reduction:get("campReductionCap"),increase:get("campIncreaseCap")});
const campActive=type=>type==="long"&&get("campEnabled")&&get("stressEnabled");
const campActors=current=>{const list=game.actors.filter(a=>a.type==="character"&&a.hasPlayerOwner);if(current&&!list.some(a=>a.uuid===current.uuid))list.unshift(current);return list;};
function readCamp(form){
  const el=form.elements,base=normalizeCamp(get("campState")),has=n=>!!el[n];
  const text=(n,fallback)=>has(n)?el[n].value:fallback,number=(n,fallback)=>has(n)?Number(el[n].value):fallback,flag=(n,fallback)=>has(n)?!!el[n].checked:fallback;
  const watchers=has("campWatcher")?Array.from(form.querySelectorAll("input[name=campWatcher]:checked")).map(x=>x.value):base.watchers;
  return normalizeCamp({weather:text("campWeather",base.weather),shelter:number("campShelter",base.shelter),shelterRoll:number("campShelterRoll",base.shelterRoll),hasTent:flag("campHasTent",base.hasTent),hasFirewood:flag("campHasFirewood",base.hasFirewood),builder:text("campBuilder",base.builder),cook:text("campCook",base.cook),cookRoll:number("campCookRoll",base.cookRoll),forager:text("campForager",base.forager),watchers,escort:flag("campEscort",base.escort),granted:number("campGranted",base.granted),refused:number("campRefused",base.refused)});
}
function inventory(actor){
  return Array.from(actor.items.values()).flatMap(item=>{
    const meta=item.getFlag(ID,"provision"),quantity=Number(item.system.quantity);
    if(!["food","water","alcohol"].includes(meta?.kind)||!(quantity>0))return [];
    if(Number.isFinite(meta.expiresAt)&&meta.expiresAt<=game.time.worldTime)return [];
    return [{...catalogData(meta.catalogId)?.provision,...meta,id:item.id,name:item.name,img:item.img,quantity}];
  });
}
function benefits(items){
  return items.reduce((total,item)=>{
    total.bonusRelief+=Math.max(0,Number(item?.relief)||0);
    if(item?.kind==="alcohol")total.added+=Math.max(0,Number(item.intoxication)||0);
    return total;
  },{bonusRelief:0,added:0});
}
const stressUpdates=new Map();
async function relieveStress(actor,amount=1){
  if(!valid(actor)||!get("stressEnabled"))return null;
  const numeric=Number(amount);
  const reduction=Number.isFinite(numeric)?Math.max(0,Math.trunc(numeric)):0;
  const previous=stressUpdates.get(actor.uuid)??Promise.resolve();
  const update=previous.catch(()=>{}).then(async()=>{
    if(!valid(actor)||!get("stressEnabled"))return null;
    const before=stats(actor).stress;
    const after=Math.max(0,before-reduction);
    if(after!==before)await actor.setFlag(ID,"stress",after);
    return {before,after};
  });
  stressUpdates.set(actor.uuid,update);
  try{return await update;}
  finally{if(stressUpdates.get(actor.uuid)===update)stressUpdates.delete(actor.uuid);}
}
function validateCanteen(item,changed={}){
  const collection=item.actor?.items??game.items;
  const system=foundry.utils.expandObject(changed).system??{};
  const target=Object.hasOwn(system,"container")?system.container:item.system?.container;
  const container=collection?.get(target);
  if(!container?.getFlag(ID,"canteen"))return;
  const meta=item.getFlag(ID,"provision")??{};
  const existing=collection.filter(i=>i.id!==item.id&&i.system.container===target).reduce((n,i)=>n+Number(i.system.quantity??0),0);
  const quantity=Number(system.quantity??item.system.quantity??1);
  if(!canFillCanteen(existing,quantity,meta.kind,meta.catalogId)){ui.notifications.warn(tr("O cantil aceita somente bebidas e até quatro porções."));return false;}
}
async function syncFoodBonus(actor,food){
  if(!valid(actor))return;
  const old=actor.effects.filter(e=>e.getFlag(ID,"foodBonus")===true);
  if(old.length)await actor.deleteEmbeddedDocuments("ActiveEffect",old.map(e=>e.id));
  if(food?.skill&&food.bonus&&Object.hasOwn(CONFIG.DND5E.skills,food.skill))await actor.createEmbeddedDocuments("ActiveEffect",[effectData({name:food.name,img:food.img,seconds:28800,changes:[{key:"system.skills."+food.skill+".bonuses.check",type:"add",value:"+"+food.bonus,priority:20}],flags:{[ID]:{foodBonus:true}}})]);
}
const stageQueues=new Map();
function syncIntox(actor){
  if(!valid(actor))return Promise.resolve();
  const previous=stageQueues.get(actor.uuid)??Promise.resolve();
  const job=previous.catch(()=>{}).then(async()=>{
    if(!valid(actor))return;
    const s=stats(actor);
    const desired=stageEffects(s.stress,s.intoxication,{stressEnabled:get("stressEnabled")&&get("stressEffects"),intoxEnabled:get("intoxEnabled")&&get("intoxEffects")});
    const managed=actor.effects.filter(e=>e.getFlag(ID,"stage")||e.getFlag(ID,"intoxication")===true);
    const wanted=new Map(desired.map(e=>[e.id,e]));
    const remove=[],update=[];
    for(const e of managed){
      const id=e.getFlag(ID,"stage"),d=wanted.get(id);
      if(!d||e.getFlag(ID,"effectRevision")!==EFFECT_REVISION){remove.push(e.id);continue;}
      wanted.delete(id);
      if(e.disabled)update.push({_id:e.id,disabled:false});
    }
    if(remove.length)await actor.deleteEmbeddedDocuments("ActiveEffect",remove);
    if(update.length)await actor.updateEmbeddedDocuments("ActiveEffect",update);
    if(wanted.size)await actor.createEmbeddedDocuments("ActiveEffect",[...wanted.values()].map(d=>effectData({name:tr(d.name),img:d.kind==="stress"?"icons/svg/terror.svg":"icons/svg/daze.svg",changes:d.changes,statuses:d.statuses,flags:{[ID]:{stage:d.id,effectRevision:EFFECT_REVISION}}})));
  });
  stageQueues.set(actor.uuid,job);
  job.finally(()=>{if(stageQueues.get(actor.uuid)===job)stageQueues.delete(actor.uuid);}).catch(()=>{});
  return job;
}
async function syncWorldEffects(){
  if(!game.user.isGM||game.users.activeGM?.id!==game.user.id)return;
  const actors=new Map(game.actors.map(actor=>[actor.uuid,actor]));
  for(const scene of game.scenes)for(const token of scene.tokens){
    if(!token.actorLink&&token.actor)actors.set(token.actor.uuid,token.actor);
  }
  for(const actor of actors.values()){
    try{
      await syncIntox(actor);
      if(!get("nutritionEnabled"))await syncFoodBonus(actor,null);
    }catch(error){console.error(ID,actor.uuid,error);}
  }
}

async function createWorldCatalog(lang){
  const rootName="Arkhron — Provisions";
  const root=game.folders.find(f=>f.type==="Item"&&!f.folder&&f.name===rootName)??await Folder.create({name:rootName,type:"Item",flags:{[ID]:{worldCatalogRoot:true}}});
  const parent=game.folders.find(f=>f.type==="Item"&&f.folder?.id===root.id&&(f.getFlag(ID,"worldCatalogLanguage")===lang||f.name===LANGUAGES[lang]))??await Folder.create({name:LANGUAGES[lang],type:"Item",folder:root.id,flags:{[ID]:{worldCatalogLanguage:lang}}});
  const inside=folder=>{for(let current=folder;current;current=current.folder)if(current.id===parent.id)return true;return false;};
  const found=new Set(game.items.filter(item=>inside(item.folder)||item.getFlag(ID,"catalogLanguage")===lang&&item.folder?.id===root.id)
    .map(item=>catalogIdentity(item.flags?.[ID])));
  const missing=languageCatalog(lang).items.filter(({source})=>!found.has(catalogIdentity(source.flags[ID])));
  const categories={};
  for(const key of new Set(missing.map(item=>item.category))){
    const name=categoryLabel(key,lang);
    categories[key]=game.folders.find(f=>f.type==="Item"&&f.folder?.id===parent.id&&(f.getFlag(ID,"category")===key||f.name===name))??await Folder.create({name,type:"Item",folder:parent.id,flags:{[ID]:{category:key,worldCatalogLanguage:lang}}});
  }
  if(missing.length)await Item.createDocuments(missing.map(({source,category})=>({...source,folder:categories[category].id})));
}
async function createRulesCompendium(lang){
  const ensureFolder=async(name,key,parent=null)=>{
    const match=game.folders.find(f=>f.type==="Compendium"&&(f.folder?.id??null)===(parent?.id??null)&&(f.getFlag(ID,"compendiumFolder")===key||f.name===name));
    return match??Folder.create({name,type:"Compendium",folder:parent?.id??null,flags:{[ID]:{compendiumFolder:key}}});
  };
  const root=await ensureFolder("Arkhron — Survival & Rest","root");
  const ensurePack=async(name,label,type,folder)=>{
    let pack=game.packs.get("world."+name);
    if(!pack){
      pack=await foundry.documents.collections.CompendiumCollection.createCompendium({name,label,type,package:"world"});
      await pack.setFolder(folder);
      if(pack.locked)await pack.configure({locked:false});
    }
    return pack;
  };
  const catalog=languageCatalog(lang),folder=await ensureFolder(catalog.folder,lang,root);
  const items=await ensurePack(catalog.itemPack,catalog.labels[0],"Item",folder);
  const guide=await ensurePack(catalog.guidePack,catalog.labels[1],"JournalEntry",folder);
  if(!items.locked){
    const docs=await items.getDocuments();
    const missing=catalog.items.filter(({source})=>!docs.some(d=>source.flags[ID].canteen?d.getFlag(ID,"canteen")===true:d.getFlag(ID,"provision")?.catalogId===source.flags[ID].provision.catalogId));
    if(missing.length){
      const categories={};
      for(const key of new Set(missing.map(i=>i.category))){
        const label=categoryLabel(key,lang),match=f=>f&&(f.getFlag(ID,"category")===key||f.name===label);
        categories[key]=items.folders?.find?.(match)??docs.map(d=>d.folder).find(match)??await Folder.create({name:label,type:"Item",flags:{[ID]:{category:key}}},{pack:items.collection});
      }
      await items.documentClass.createDocuments(missing.map(({source,category})=>({...source,folder:categories[category].id})),{pack:items.collection});
    }
  }
  if(!guide.locked){
    const docs=await guide.getDocuments();
    if(!docs.some(d=>d.getFlag(ID,"guideLanguage")===lang))await guide.documentClass.createDocuments([catalog.journal],{pack:guide.collection});
  }
}

let importingCatalog=false;
class CatalogImport extends Base{
  static DEFAULT_OPTIONS={id:"arkhron-survival-catalog",classes:["as-app"],window:{title:"Survival & Rest"},position:{width:440}};
  static PARTS={main:{template:"modules/"+ID+"/templates/catalog.hbs"}};
  async _prepareContext(){
    return {languages:Object.entries(LANGUAGES).map(([id,label])=>({id,label,selected:id===get("language")}))};
  }
  _onRender(context,options){
    super._onRender(context,options);
    const form=this.element.querySelector("form");
    form.addEventListener("submit",async event=>{
      event.preventDefault();
      if(!game.user.isGM||importingCatalog)return;
      const lang=form.elements.language.value;
      if(!Object.hasOwn(LANGUAGES,lang))return;
      const button=form.querySelector("button[type=submit]");
      importingCatalog=true;
      button.disabled=true;
      try{
        if(form.elements.world.checked)await createWorldCatalog(lang);
        if(form.elements.packs.checked)await createRulesCompendium(lang);
        ui.notifications.info(tr("Catálogo importado."));
        await this.close();
      }catch(error){
        console.error(ID,error);
        ui.notifications.error(tr("Não foi possível importar o catálogo."));
      }finally{
        importingCatalog=false;
        button.disabled=false;
      }
    });
  }
}
class SurvivalSettings extends Base{
  static DEFAULT_OPTIONS={id:"arkhron-survival-settings",classes:["as-app"],window:{title:"Arkhron — Survival & Rest",resizable:true},position:{width:650,height:740}};
  static PARTS={main:{template:"modules/"+ID+"/templates/settings.hbs"}};
  async _prepareContext(){
    const lang=get("language");
    return {groups:SETTINGS_GROUPS.map(g=>({...g,label:g.id==="stressEnabled"?tr("Estresse"):settingText(g.id,lang),fields:g.keys.map(key=>{
      const spec=game.settings.settings.get(ID+"."+key),value=get(key),isBoolean=spec.type===Boolean;
      return {key,label:["nutritionEnabled","nutritionExhaustion","intoxEnabled","stressEnabled"].includes(key)?key==="stressEnabled"?tr("Estresse"):settingText(key,lang):spec.name,hint:settingHint(key,lang),value,isBoolean,isSelect:!!spec.choices,primary:key===g.id,range:spec.range,choices:spec.choices?Object.entries(spec.choices).map(([id,label])=>({id,label,selected:id===value})):[]};
    })})),save:settingText("save",lang),title:settingText("settings",lang)};
  }
  _onRender(context,optionsArg){
    super._onRender(context,optionsArg);
    const form=this.element.querySelector("form");
    const update=()=>{for(const group of form.querySelectorAll("[data-rule]")){const toggle=group.querySelector("[data-primary]");if(!toggle)continue;group.classList.toggle("as-rule-off",!toggle.checked);for(const el of group.querySelectorAll("input:not([data-primary]),select"))el.disabled=!toggle.checked;}};
    form.addEventListener("change",update);update();
    form.addEventListener("submit",async e=>{
      e.preventDefault();if(!game.user.isGM)return;
      const save=form.querySelector("[type=submit]");save.disabled=true;
      try{for(const field of form.querySelectorAll("[data-setting]")){if(field.disabled)continue;const spec=game.settings.settings.get(ID+"."+field.name);const value=spec.type===Boolean?field.checked:spec.type===Number?Math.min(spec.range.max,Math.max(spec.range.min,Number(field.value))):field.value;if(value!==get(field.name))await game.settings.set(ID,field.name,value);}
        await syncWorldEffects();ui.notifications.info(settingText("saved",get("language")));await this.close();
      }catch(err){console.error(ID,err);ui.notifications.error(settingText("failed",get("language")));}finally{save.disabled=false;}
    });
  }
}
const selected=()=>globalThis.canvas?.tokens?.controlled?.map(t=>t.actor).find(valid)??(valid(game.user.character)?game.user.character:null)??game.actors.find(valid);
const environmentLabels={safe:"Seguro",exposed:"Exposto",hostile:"Hostil"};
const weatherLabels={mild:"Ameno",uncomfortable:"Desconfortável",severe:"Severo"};
const shelterLabels=["Sem abrigo","Abrigo improvisado","Abrigo completo"];
const cookLabels={burnt:"Refeição queimada",warm:"Refeição quente",feast:"Banquete"};
const watchLabels={none:"Sem vigia",partial:"Vigília parcial",full:"Vigília completa"};
const signed=n=>(n>0?"+":n<0?"−":"")+Math.abs(n);
function ledgerRows(p){
  const o=p.outcome,rows=[];
  if(o.hungry)rows.push([tr("Sem comida"),1]);
  if(o.thirsty)rows.push([tr("Sem bebida"),1]);
  if(o.risk)rows.push([tr(environmentLabels[p.env]),o.risk]);
  if(p.reliefBase)rows.push([tr("Descanso seguro"),-p.reliefBase]);
  if(p.bonusRelief)rows.push([tr("Provisões"),-p.bonusRelief]);
  return rows;
}
function campRows(result){
  const names={comfort:()=>tr("Conforto do abrigo"),weather:l=>tr("Clima")+" · "+tr(weatherLabels[l.label]),cooking:l=>tr(cookLabels[l.label]),watch:l=>tr(watchLabels[l.label]),escort:()=>tr("Escolta"),sleep:()=>tr("Sono reparador"),story:()=>tr("Histórias na fogueira"),hidden:()=>tr("Acampamento escondido"),granted:()=>tr("Pedidos atendidos"),refused:()=>tr("Pedidos recusados")};
  return (result?.lines??[]).map(l=>[names[l.key]?.(l)??l.key,l.delta]);
}
function fillLedger(container,rows,total,note,empty){
  container.replaceChildren();
  const list=document.createElement("ul");list.className="as-ledger-list";
  for(const [label,delta] of rows){
    const li=document.createElement("li");li.className=delta>0?"as-up":"as-down";
    const name=document.createElement("span");name.textContent=label;
    const value=document.createElement("strong");value.textContent=signed(delta);
    li.append(name,value);list.append(li);
  }
  if(!rows.length){const li=document.createElement("li");li.textContent=empty;list.append(li);}
  container.append(list);
  if(total!==null){const t=document.createElement("p");t.className="as-ledger-total";t.textContent=tr("Total do acampamento")+": "+signed(total);container.append(t);}
  if(note){const n=document.createElement("small");n.textContent=note;container.append(n);}
}
let panel;
// Tela do acampamento: no descanso do grupo, ela substitui os campos manuais da etapa Acampamento.
const screened=()=>get("campScreen")&&get("groupRest")&&get("nutritionEnabled")&&campActive("long");
const board=createCampScreen({ID,Base,get,tr,signed,toggles:campToggles,caps:campCaps,labels:{environment:environmentLabels,weather:weatherLabels,shelter:shelterLabels,cook:cookLabels},
  onContinue:async()=>{if(!panel?.rendered)await openRest();panel?.goTo?.("supplies");panel?.bringToFront?.();},
  onEnd:async()=>{await panel?.close();}});
const refreshCamp=()=>{panel?.refresh?.();board.sync();};
function fillMembers(container,gp,campOnly){
  container.replaceChildren();
  const list=document.createElement("ul");list.className="as-ledger-list";
  for(const {actor,p,portions} of gp.rows){
    const delta=campOnly?(p.campResult?.delta??0):p.outcome.delta;
    const li=document.createElement("li");li.className=delta>0?"as-up":delta<0?"as-down":"";
    const name=document.createElement("span");
    const meal=campOnly?[]:[p.outcome.hungry?tr("Sem comida"):portions.food,p.outcome.thirsty?tr("Sem bebida"):portions.water];
    name.textContent=[actor.name,...meal.filter(Boolean)].join(" · ");
    const value=document.createElement("strong");
    value.textContent=campOnly||!p.track?signed(delta):p.outcome.before+" → "+p.outcome.after+" ("+signed(delta)+")";
    li.append(name,value);list.append(li);
  }
  container.append(list);
}
async function findItem(actor,id){return actor?.items?.get?.(id)??Array.from(actor?.items??[]).find(i=>i.id===id)??null;}
// Descansa todos os participantes com as porções escolhidas do estoque do grupo.
async function runGroup(app,gp,form){
  const rows=gp.rows,keys=[],done=[];
  const listed=kind=>gp.meal[kind].stacks.filter(x=>gp.meal[kind].items.has(x.key)).map(x=>({name:x.name,quantity:gp.meal[kind].items.get(x.key)}));
  for(const r of rows)busy.add(r.actor.uuid);
  const submit=form.querySelector("[type=submit]");if(submit)submit.disabled=true;
  try{
    for(const r of rows){
      const key=foundry.utils.randomID()+"-"+keys.length;
      plans.set(key,{actorUuid:r.actor.uuid,owner:game.user.id,group:true,...r.p});keys.push(key);
      await r.actor.initiateRest({type:"long",dialog:false,[MARK]:key});
      if(plans.get(key)?.completed)done.push(r);
    }
    // Porções emprestadas saem do inventário de quem as carregava, depois que o descanso foi concluído.
    for(const m of transfers(done.flatMap(r=>r.borrowed))){
      const donor=await fromUuid(m.uuid),item=await findItem(donor,m.itemId);
      if(item)await item.update({"system.quantity":Math.max(0,Number(item.system.quantity)-m.count)});
    }
    if(done.length)Hooks.callAll(ID+".groupRestCompleted",done.map(r=>r.actor),{food:listed("food"),water:listed("water"),type:"long"});
    if(done.length===rows.length){await app.close();if(board.state().open)await board.dispatch({type:"close"});}
    else ui.notifications.warn(tr("Não foi possível concluir o descanso."));
  }catch(error){console.error(ID,error);ui.notifications.error(tr("Não foi possível concluir o descanso."));}
  finally{
    for(const k of keys)plans.delete(k);
    for(const r of rows)busy.delete(r.actor.uuid);
    const b=app.element?.querySelector("[type=submit]");if(b)b.disabled=false;
  }
}
const ruleState=type=>restRuleState(type,Object.fromEntries(["nutritionEnabled","stressEnabled","intoxEnabled","shortSupplies","stressShort"].map(k=>[k,get(k)])));
const groupActive=()=>game.user.isGM&&get("groupRest")&&get("nutritionEnabled");
const envOf=(gm,form)=>gm&&Object.hasOwn(ENVIRONMENTS,form.elements.environment.value)?form.elements.environment.value:get("environment");
const campOf=(gm,form,track,type)=>track&&campActive(type)?(gm&&form.elements.campForager?readCamp(form):normalizeCamp(get("campState"))):null;
function computeOptions(actor,type,{food,water,foodExempt,waterExempt,env,camp,shared={}}){
  const current=stats(actor),{needs,track,alcohol}=ruleState(type);
  const items=inventory(actor);
  const b=benefits([items.find(i=>i.id===food)??shared.food,items.find(i=>i.id===water)??shared.water]),recovery=get(type==="long"?"intoxLongRecovery":"intoxShortRecovery");
  const campResult=camp?campOutcome(camp,{environment:env,actorUuid:actor.uuid,ate:food!=="none",toggles:campToggles(),caps:campCaps()}):null;
  const outcome=calculateRest({stress:current.stress,food:food!=="none",water:water!=="none",foodExempt,waterExempt,environment:track?env:"safe",track,relief:get("relief"),bonusRelief:b.bonusRelief,campDelta:campResult?.delta??0,stressCap:stressLimit(),threshold:get("exhaustionThreshold")});
  const reliefBase=!outcome.hungry&&!outcome.thirsty&&!outcome.risk&&track?Math.max(0,Math.trunc(Number(get("relief")))||0):0;
  return {food,water,foodExempt,waterExempt,env,outcome,camp,campResult,reliefBase,bonusRelief:b.bonusRelief,needs,track,alcohol,type,recovery,shared,intoxication:alcohol?intoxAfter(current.intoxication,b.added,recovery):current.intoxication};
}
function options(actor,form,type){
  const current=stats(actor),gm=game.user.isGM,{needs,track,alcohol}=ruleState(type);
  const foodExempt=gm?form.elements.foodExempt.checked:current.foodExempt;
  const waterExempt=gm?form.elements.waterExempt.checked:current.waterExempt;
  const food=needs&&!foodExempt?form.elements.food.value:"supplied";
  const drink=inventory(actor).find(i=>i.id===form.elements.water.value);
  const water=needs&&!waterExempt?form.elements.water.value:alcohol&&drink?.kind==="alcohol"?drink.id:"supplied";
  const env=envOf(gm,form);
  return computeOptions(actor,type,{food,water,foodExempt,waterExempt,env,camp:campOf(gm,form,track,type)});
}
// Descanso em grupo: estoque somado, uma escolha de comida e de bebida para todos.
function groupMembers(){
  const owned=campActors(null);
  // Sem personagens com jogador atribuído (mesa de teste), usa todos os personagens do mundo.
  return owned.length?owned:game.actors.filter(a=>a.type==="character");
}
function groupStock(actors){
  const nutrition=get("nutritionEnabled");
  return buildStock(actors.map(a=>({uuid:a.uuid,items:inventory(a)})),{drinkFilter:i=>nutrition?true:i.kind==="alcohol"});
}
// picks: {food:{external,items:Map},water:{external,items:Map}} — porções escolhidas por tipo.
function groupPlan(form,actors,picks){
  const type="long",{needs,track}=ruleState(type);
  const checked=name=>new Set(Array.from(form.querySelectorAll("input[name="+name+"]:checked")).map(x=>x.value));
  const stock=groupStock(actors),live=screened(),env=live&&board.state().open?board.state().environment:envOf(true,form),camp=live&&track?board.camp():campOf(true,form,track,type);
  const side=(kind,stacks,exempt)=>{
    const consumers=needs?actors.filter(a=>!exempt.has(a.uuid)).map(a=>a.uuid):[];
    const items=clampPicks(stacks,picks[kind].items,consumers.length),{served,missing}=distribute(stacks,items,consumers);
    const chosen=pickTotal(items),external=picks[kind].external;
    // Porções trazidas pela caça e coleta cobrem quem ficou sem.
    const foraged=kind==="food"&&live&&camp&&!external?missing.slice(0,camp.foraged):[];
    return {stacks,items,exempt,served,external,foraged,need:consumers.length,chosen,available:stacks.reduce((n,x)=>n+x.quantity,0),missing:external?[]:missing.slice(foraged.length)};
  };
  const meal={food:side("food",stock.food,checked("groupFoodExempt")),water:side("water",stock.drink,checked("groupWaterExempt"))};
  const rows=actors.map(actor=>{
    const shared={},borrowed=[],ids={},portions={};
    for(const kind of ["food","water"]){
      const m=meal[kind],got=m.served.get(actor.uuid);
      ids[kind]=!needs||m.exempt.has(actor.uuid)||m.external?"supplied":"none";
      if(m.foraged.includes(actor.uuid)){ids[kind]="supplied";portions[kind]=tr("Caçando / Coletando");}
      if(!got)continue;
      portions[kind]=got.stack.name;
      if(got.uuid===actor.uuid)ids[kind]=got.itemId;
      else{ids[kind]="supplied";shared[kind]=inventory(actors.find(a=>a.uuid===got.uuid)).find(i=>i.id===got.itemId)??got.stack;borrowed.push({uuid:got.uuid,itemId:got.itemId});}
    }
    const p=computeOptions(actor,type,{...ids,foodExempt:needs&&meal.food.exempt.has(actor.uuid),waterExempt:needs&&meal.water.exempt.has(actor.uuid),env,camp,shared});
    return {actor,p,borrowed,portions};
  });
  return {rows,stock,meal,needs,env,camp};
}
// Medidor no estilo do descanso longo de Baldur's Gate 3: porções escolhidas / necessárias.
function paintMeal(form,gp,empty){
  const names=new Map(gp.rows.map(r=>[r.actor.uuid,r.actor.name]));
  for(const box of form.querySelectorAll("[data-meal]")){
    const m=gp.meal[box.dataset.meal],need=empty?0:m.need,chosen=empty?0:m.chosen,filled=m.external?need:chosen+(empty?0:m.foraged.length),lack=need-filled;
    const q=sel=>box.querySelector(sel);
    q("[data-meter-count]").textContent=filled+" / "+need;
    const status=q("[data-meter-status]");
    status.textContent=lack>0?tr("Faltam")+": "+lack:tr("Completo");
    const meter=q("[data-meter]");
    meter.classList.toggle("full",lack<=0);
    meter.setAttribute("aria-valuemax",String(need));meter.setAttribute("aria-valuenow",String(filled));
    const bar=q("[data-meter-bar]");bar.replaceChildren();
    for(let i=0;i<need;i++){const seg=document.createElement("span");seg.className=i<chosen?"on":i<filled?"ext":"";bar.append(seg);}
    q("[data-meter-stock]").textContent=tr("Estoque do grupo")+": "+(empty?0:m.available);
    const out=q("[data-meter-missing]");out.hidden=empty||!m.missing.length;
    out.textContent=tr("Sem porção")+": "+m.missing.map(u=>names.get(u)).join(", ");
    q("[data-pick-auto]").disabled=empty||m.external||filled>=need||chosen>=m.available;
    q("[data-pick-clear]").disabled=!m.external&&!chosen;
    const ext=q("[data-pick-external]");ext.classList.toggle("selected",m.external);ext.setAttribute("aria-pressed",String(m.external));
    for(const card of box.querySelectorAll("[data-stack]")){
      const stack=m.stacks.find(x=>x.key===card.dataset.stack),n=m.items.get(card.dataset.stack)??0,total=empty?0:stack?.quantity??0;
      card.hidden=!total;card.classList.toggle("selected",n>0);
      card.querySelector("[data-pick-count]").textContent=n+" / "+total;
      card.querySelector("[data-pick=remove]").disabled=n<=0;
      for(const b of card.querySelectorAll("[data-pick=add]"))b.disabled=n>=total||chosen>=need||m.external;
    }
  }
}
class SurvivalPanel extends Base{
  static DEFAULT_OPTIONS={id:"arkhron-survival-panel",window:{title:"Arkhron — Survival & Rest",resizable:true},position:{width:600,height:670},classes:["as-app"]};
  static PARTS={main:{template:"modules/"+ID+"/templates/rest.hbs"}};
  constructor(actor,type="long",config={},group=false){super();this.actor=actor;this.restType=type;this.originalConfig=config;this.group=group;this.picks={food:{external:false,items:new Map()},water:{external:false,items:new Map()}};}
  get title(){return this.group?tr("Descanso do grupo"):tr(this.restType==="short"?"Descanso curto":"Descanso longo");}
  // Abre a tela do acampamento para todos, com os personagens do grupo.
  async startCamp(){
    if(!this.group||!screened()||board.state().open)return;
    const camp=normalizeCamp(get("campState"));
    if(camp.granted||camp.refused)await game.settings.set(ID,"campState",{...camp,granted:0,refused:0});
    await board.dispatch({type:"open",id:foundry.utils.randomID(),environment:get("environment"),people:groupMembers().map(a=>a.uuid)});
  }
  async _prepareContext(){
    const actor=this.actor,s=stats(actor),otherActors=game.actors.filter(valid);
    if(!otherActors.some(a=>a.uuid===actor.uuid))otherActors.unshift(actor);
    const label=i=>({...i,skillLabel:i.skill?game.i18n.localize(CONFIG.DND5E.skills[i.skill]?.label??i.skill):""});
    const items=inventory(actor).map(label);
    let foods=items.filter(i=>i.kind==="food"),drinks=items.filter(i=>get("nutritionEnabled")?i.kind!=="food":i.kind==="alcohol"),participants=[];
    if(this.group){
      const members=groupMembers(),stock=groupStock(members);
      participants=members.map(a=>{const st=stats(a),scene=board.state();return {uuid:a.uuid,joined:!(screened()&&scene.open)||scene.people.includes(a.uuid),name:a.name,img:a.img,stress:st.stress,foodExempt:st.foodExempt,waterExempt:st.waterExempt};});
      foods=stock.food.map(label);drinks=stock.drink.map(label);
    }
    const camp=normalizeCamp(get("campState")),people=campActors(actor),pick=id=>people.map(a=>({uuid:a.uuid,name:a.name,selected:a.uuid===id}));
    const campContext={campScreen:this.group&&screened(),campOffer:this.group&&get("stressEnabled")&&!get("campEnabled"),campAvailable:get("campEnabled")&&get("stressEnabled"),campGm:game.user.isGM,camp,maxRequests:MAX_REQUESTS,campToggle:campToggles(),
      campWeatherOptions:Object.keys(weatherLabels).map(id=>({id,label:tr(weatherLabels[id]),selected:camp.weather===id})),
      campShelterOptions:shelterLabels.map((label,id)=>({id,label:tr(label),selected:camp.shelter===id})),
      campBuilders:pick(camp.builder),campCooks:pick(camp.cook),campForagers:pick(camp.forager),
      campWatchers:people.map(a=>({uuid:a.uuid,name:a.name,checked:camp.watchers.includes(a.uuid)}))};
    return {...campContext,actor,grittyRealism:get("grittyRealism"),requested:Boolean(this.originalConfig.request),actors:otherActors.map(a=>({uuid:a.uuid,name:a.name,selected:a.uuid===actor.uuid})),hp:actor.system.attributes.hp,exhaustion:actor.system.attributes.exhaustion??0,stress:s.stress,intoxication:s.intoxication,intoxCap:INTOX_CAP,cap:stressLimit(),short:this.restType==="short",gm:game.user.isGM,foodExempt:s.foodExempt,waterExempt:s.waterExempt,foods,drinks,group:this.group,participants,environments:Object.keys(ENVIRONMENTS).map(id=>({id,label:tr(environmentLabels[id]),selected:(this.group&&screened()&&board.state().open?board.state().environment:get("environment"))===id})),shortSupplies:get("shortSupplies"),stressEnabled:get("stressEnabled"),intoxEnabled:get("intoxEnabled"),nutritionEnabled:get("nutritionEnabled"),missedFood:Number(actor.getFlag(ID,"missedFoodDays")??0),lastNutrition:actor.getFlag(ID,"lastNutrition")};
  }
  _onRender(context,optionsArg){
    super._onRender(context,optionsArg);
    const form=this.element.querySelector("form"),actor=this.actor;
    let latest=null;
    const stepsFor=p=>["summary",...(p.camp?["camp"]:[]),...(p.needs||p.alcohol?["supplies"]:[]),"confirm"];
    const grouped=this.group;
    const members=()=>{const ids=new Set(Array.from(form.querySelectorAll("input[name=groupMember]:checked")).map(x=>x.value));return groupMembers().filter(a=>ids.has(a.uuid));};
    const update=()=>{
      const type=grouped?"long":this.originalConfig.request?this.restType:form.elements.restType.value;
      const chosen=grouped?members():[];
      const gp=grouped?groupPlan(form,chosen.length?chosen:[actor],this.picks):null;
      if(gp&&chosen.length)for(const kind of ["food","water"])this.picks[kind].items=gp.meal[kind].items;
      const p=gp?gp.rows[0].p:options(actor,form,type);
      const summary=form.querySelector("[data-summary]");
      summary.textContent=gp?tr("Participantes")+": "+chosen.length:p.track?tr("Estresse previsto")+": "+p.outcome.before+" → "+p.outcome.after:tr("Estresse não será alterado.");
      summary.hidden=gp?false:!get("stressEnabled");
      form.querySelector("[data-intox]").textContent=gp?"":tr("Embriaguez")+": "+stats(actor).intoxication+" → "+p.intoxication;
      form.querySelector("[data-intox]").hidden=gp?true:!p.alcohol;
      form.querySelector("[data-supplies]").hidden=!p.needs&&!p.alcohol;
      if(gp){
        paintMeal(form,gp,!chosen.length);
      }else{
        form.querySelector("[data-choice=food]").closest(".as-provision-row").hidden=!p.needs;
        form.querySelector("[data-exempt]").hidden=!p.needs;
        form.elements.food.disabled=p.foodExempt||!p.needs;
        form.elements.water.disabled=!p.alcohol&&(p.waterExempt||!p.needs);
        for(const row of form.querySelectorAll("[data-choice]"))for(const button of row.querySelectorAll("button")){const select=form.elements[row.dataset.choice];const alcoholOnly=row.dataset.choice==="water"&&(!p.needs||p.waterExempt);const drink=inventory(actor).find(i=>i.id===button.dataset.value);button.hidden=!!(alcoholOnly&&drink&&drink.kind!=="alcohol");button.disabled=select.disabled;const selected=button.dataset.value===select.value;button.classList.toggle("selected",selected);button.setAttribute("aria-pressed",String(selected));}
      }
      form.querySelector("[data-risk]").textContent=tr(environmentLabels[p.env])+" · +"+p.outcome.risk;
      latest=p;
      const steps=stepsFor(p);
      if(!steps.includes(this.step))this.step=steps[0];
      const index=steps.indexOf(this.step),last=index>=steps.length-1;
      for(const el of form.querySelectorAll("[data-step]"))el.hidden=el.dataset.step!==this.step;
      for(const el of form.querySelectorAll("[data-ind]")){const at=steps.indexOf(el.dataset.ind);el.hidden=at<0;el.classList.toggle("active",at===index);el.classList.toggle("done",at>=0&&at<index);}
      form.querySelector("[data-nav=prev]").hidden=index<=0;
      form.querySelector("[data-nav=restart]").hidden=index<=0;
      form.querySelector("[data-nav=next]").hidden=last;
      form.querySelector("[data-complete]").hidden=!last;
      const note=p.campResult?.capped?tr("Limite aplicado"):"";
      for(const box of form.querySelectorAll("[data-ledger]")){
        const camp=campRows(p.campResult);
        if(gp){fillMembers(box,gp,box.dataset.ledger==="camp");continue;}
        if(box.dataset.ledger==="camp")fillLedger(box,camp,p.campResult?.delta??0,note,tr("Sem ajustes de acampamento."));
        else fillLedger(box,[...ledgerRows(p),...camp],null,note,"0");
      }
      const turns=form.querySelector("[data-turns]");
      if(turns&&p.camp)turns.textContent=watchTurns(p.camp)+" / "+WATCH_TURNS;
    };
    this.refresh=()=>{
      if(!this.rendered)return;
      const scene=board.state();if(grouped&&screened()&&scene.open)form.elements.environment.value=scene.environment;
      update();
    };
    this.goTo=step=>{this.step=step;update();};
    const go=offset=>{const steps=latest?stepsFor(latest):[];if(!steps.length)return;this.step=steps[Math.max(0,Math.min(steps.length-1,steps.indexOf(this.step)+offset))];update();};
    form.addEventListener("click",e=>{
      if(e.target?.closest?.("[data-camp-open]")){
        if(!board.state().open)this.startCamp();else{board.dispatch({type:"phase",phase:board.state().phase==="attack"?"attack":"camp"});board.show();}
        return;
      }
      if(e.target?.closest?.("[data-camp-enable]")){
        game.settings.set(ID,"campEnabled",true).then(async()=>{await this.render();this.startCamp();}).catch(error=>console.error(ID,error));
        return;
      }
      const button=e.target?.closest?.("[data-nav]");
      if(!button)return;
      if(button.dataset.nav==="restart"){this.step=undefined;update();}else go(button.dataset.nav==="next"?1:-1);
    });
    for(const box of form.querySelectorAll("[data-meal]"))box.addEventListener("click",e=>{
      const kind=box.dataset.meal,pick=this.picks[kind],hit=sel=>e.target.closest(sel);
      if(e.target.closest("button")?.disabled)return;
      if(hit("[data-pick-clear]")){pick.items=new Map();pick.external=false;}
      else if(hit("[data-pick-external]"))pick.external=!pick.external;
      else if(hit("[data-pick-auto]")){const m=groupPlan(form,members(),this.picks).meal[kind];pick.items=autoPick(m.stacks,m.items,m.need-m.foraged.length);}
      else if(hit("[data-pick]")){
        const key=hit("[data-stack]").dataset.stack,n=(pick.items.get(key)??0)+(hit("[data-pick]").dataset.pick==="add"?1:-1);
        pick.items=new Map(pick.items);if(n>0)pick.items.set(key,n);else pick.items.delete(key);
      }else return;
      update();
    });
    for(const row of form.querySelectorAll("[data-choice]"))row.addEventListener("click",e=>{const button=e.target.closest("button[data-value]");if(!button||button.disabled)return;form.elements[row.dataset.choice].value=button.dataset.value;update();});
    form.addEventListener("change",async e=>{
      if(e.target.name==="actorUuid"){
        if(this.originalConfig.request)return;
        const next=await fromUuid(e.target.value);if(valid(next)){this.actor=next;this.restType=form.elements.restType.value;this.originalConfig={};this.render();}return;
      }
      if(grouped&&screened()&&board.state().open){
        if(e.target.name==="environment"){board.dispatch({type:"environment",environment:e.target.value});}
        if(e.target.name==="groupMember")board.dispatch({type:"people",people:members().map(a=>a.uuid)});
      }
      if(game.user.isGM&&e.target.name?.startsWith("camp")&&form.elements.campForager){
        try{await game.settings.set(ID,"campState",readCamp(form));}catch(error){console.error(ID,error);}
      }
      update();
    });
    form.addEventListener("input",e=>{if(e.target?.type==="number")update();});
    form.addEventListener("submit",async e=>{
      e.preventDefault();if(!valid(actor)||busy.has(actor.uuid))return;
      const order=latest?stepsFor(latest):[];
      if(order.length&&this.step!==order[order.length-1]){go(1);return;}
      if(grouped){
        const chosen=members();
        if(!chosen.length){ui.notifications.warn(tr("Selecione ao menos um personagem."));return;}
        if(chosen.some(a=>busy.has(a.uuid)))return;
        if(screened()&&board.state().phase==="attack"){ui.notifications.warn(tr("Resolva o ataque ao acampamento antes de descansar."));return;}
        await runGroup(this,groupPlan(form,chosen,this.picks),form);
        return;
      }
      const type=this.originalConfig.request?this.restType:form.elements.restType.value;
      const p=options(actor,form,type);
      const check=planConsumption([p.food,p.water],inventory(actor));if(!check.ok){ui.notifications.warn(tr("Provisões insuficientes."));return;}
      const key=foundry.utils.randomID();plans.set(key,{actorUuid:actor.uuid,owner:game.user.id,...p});
      busy.add(actor.uuid);form.querySelector("[type=submit]").disabled=true;
      try{
        // The native rest dialog and recovery rules remain authoritative.
        await actor.initiateRest({...this.originalConfig,type,dialog:true,[MARK]:key});
        if(plans.get(key)?.completed)await this.close();
      }catch(error){console.error(ID,error);ui.notifications.error(tr("Não foi possível concluir o descanso."));}
      finally{plans.delete(key);busy.delete(actor.uuid);const b=this.element?.querySelector("[type=submit]");if(b)b.disabled=false;}
    });
    update();
  }
}
async function openRest(actor=selected(),type="long",config={}){
  if(!valid(actor)){ui.notifications.warn(tr("Selecione um personagem que você controla."));return;}
  await panel?.close();
  const next=new SurvivalPanel(actor,type,config,type==="long"&&!config?.request&&groupActive()&&groupMembers().length>0);
  panel=next;
  try{
    await next.render({force:true});
    if(!next.rendered||!next.element?.querySelector("form"))throw Error("Survival rest panel did not render");
    if(board.state().open&&next.group&&screened())board.sync();else await next.startCamp();
  }catch(error){
    if(panel===next)panel=null;
    await next.close().catch(()=>{});
    throw error;
  }
}
function intercept(type,actor,config){
  if(config&&get("grittyRealism")&&["character","group"].includes(actor?.type)){
    config.duration=(type==="short"?1:7)*24*60;
  }
  if(!get("intercept")||(!get("nutritionEnabled")&&!get("stressEnabled")&&!get("intoxEnabled"))||!valid(actor)||config?.[MARK]||config?.dialog===false||busy.has(actor.uuid))return;
  if(type==="long"&&!game.user.isGM&&get("groupRest")&&get("nutritionEnabled")&&!config?.request){
    if(board.state().open)board.show();
    else ui.notifications.info(tr("Somente o mestre conduz o descanso longo do grupo."));
    return false;
  }
  busy.add(actor.uuid);
  // The hook must return false synchronously; resume the native dialog if the panel fails.
  void (async()=>{
    try{
      await openRest(actor,type,config);
    }catch(error){
      console.error(ID,error);
      ui.notifications.warn(tr("Não foi possível concluir o descanso.")+" — D&D5e");
      await actor.initiateRest({...config,type,dialog:true,[MARK]:true});
    }finally{busy.delete(actor.uuid);}
  })().catch(error=>console.error(ID,error));
  return false;
}
function applyPlan(actor,result,config){
  const p=plans.get(config?.[MARK]);
  if(!p||p.completed||p.actorUuid!==actor.uuid||p.owner!==game.user.id||!valid(actor))return;
  const current=stats(actor),items=inventory(actor);
  const consume=planConsumption([p.food,p.water],items);
  if(!consume.ok||consume.updates.some(u=>result.deleteItems?.includes(u._id))){ui.notifications.warn(tr("Provisões insuficientes."));return false;}
  const updates=mergeItemUpdates(result.updateItems??[],consume.updates);
  if(!updates){ui.notifications.warn(tr("Conflito de atualização de provisões."));return false;}
  // Recalculate from the latest persisted stress immediately before the native commit.
  p.consumed={
    food:items.find(i=>i.id===p.food)??p.shared?.food??null,
    water:items.find(i=>i.id===p.water)??p.shared?.water??null
  };
  const b=benefits(Object.values(p.consumed));
  const food=p.consumed.food;
  p.foodBonus=p.needs&&food?.skill&&food.bonus&&Object.hasOwn(CONFIG.DND5E.skills,food.skill)?food:null;
  const s=calculateRest({stress:current.stress,food:p.food!=="none",water:p.water!=="none",foodExempt:p.foodExempt,waterExempt:p.waterExempt,environment:p.track?p.env:"safe",track:p.track,relief:get("relief"),bonusRelief:b.bonusRelief,campDelta:p.campResult?.delta??0,stressCap:stressLimit(),threshold:get("exhaustionThreshold")});
  result.updateItems=updates;result.updateData??={};
  if(p.track)result.updateData["flags."+ID+".stress"]=s.after;
  if(p.alcohol)result.updateData["flags."+ID+".intoxication"]=intoxAfter(current.intoxication,b.added,p.recovery);
  if(game.user.isGM&&p.needs){result.updateData["flags."+ID+".foodExempt"]=p.foodExempt;result.updateData["flags."+ID+".waterExempt"]=p.waterExempt;}
  const nutrition=nutritionOutcome(actor.getFlag(ID,"missedFoodDays"),p.food!=="none"||p.foodExempt,p.water!=="none"||p.waterExempt,{daily:p.needs&&p.type==="long",automatic:get("nutritionExhaustion")});
  if(p.needs&&p.type==="long"){result.updateData["flags."+ID+".missedFoodDays"]=nutrition.missed;result.updateData["flags."+ID+".lastNutrition"]={food:nutrition.food,water:nutrition.water};}
  if(s.exhaustionGain||nutrition.gain||nutrition.blocksRecovery){
    const path="system.attributes.exhaustion";
    const native=Number(result.updateData[path]??foundry.utils.getProperty(result.updateData,path)??actor.system.attributes.exhaustion??0);
    result.updateData[path]=Math.max(0,Math.min(6,(nutrition.blocksRecovery?Math.max(native,Number(actor.system.attributes.exhaustion??0)):native)+s.exhaustionGain+nutrition.gain));
  }
}
function renderMeters(app,html){
  const actor=app.document??app.actor,root=html instanceof HTMLElement?html:html?.[0]??app.element;
  if(actor?.type!=="character"||!root?.querySelector)return;
  const group=root.querySelector(".sidebar .stats .meter.hit-dice")?.closest(".meter-group");
  if(!group)return;
  root.querySelectorAll(".as-sheet-meter").forEach(e=>e.remove());
  root.querySelector(".as-sheet-meters")?.remove();
  const s=stats(actor),rows=[];
  for(const [key,label,value,max,color] of [["stress","Estresse",s.stress,stressLimit(),"stress"],["intoxication","Embriaguez",s.intoxication,INTOX_CAP,"intox"]]){
    if(!get(key==="stress"?"stressEnabled":"intoxEnabled"))continue;
    const row=document.createElement("div");row.className="meter-group as-sheet-meter "+color;row.dataset.stage=stageIndex(key,value);
    const title=document.createElement("div");title.className="label roboto-condensed-upper";const labelText=document.createElement("span");labelText.textContent=tr(label);title.append(labelText);const stage=document.createElement("span");stage.className="as-stage-name";stage.textContent=tr(stageName(key,value));title.append(stage);
    const bar=document.createElement("div");bar.className="meter as-meter-track";
    const meter=document.createElement("div");meter.className="as-meter-value";meter.setAttribute("role","meter");meter.setAttribute("aria-label",tr(label));meter.setAttribute("aria-valuemin","0");meter.setAttribute("aria-valuemax",String(max));meter.setAttribute("aria-valuenow",String(value));meter.setAttribute("aria-valuetext",value+" / "+max+" · "+tr(stageName(key,value)));
    const fill=document.createElement("span");fill.className="as-meter-fill";fill.style.width=Math.min(100,Math.max(0,value/max*100))+"%";
    const count=document.createElement("strong");count.textContent=value+" / "+max;meter.append(fill,count);bar.append(meter);row.append(title,bar);
    if(valid(actor)){const controls=document.createElement("div");controls.className="as-meter-controls";for(const delta of [-1,1]){const btn=document.createElement("button");btn.type="button";btn.textContent=delta<0?"−":"+";btn.title=tr(label);btn.setAttribute("aria-label",tr(label)+" "+(delta<0?"−1":"+1"));btn.addEventListener("click",async e=>{e.preventDefault();e.stopPropagation();if(!valid(actor))return;const next=Math.min(max,Math.max(0,stats(actor)[key]+delta));await actor.setFlag(ID,key,next);await syncIntox(actor);renderMeters(app,root);});controls.append(btn);}bar.append(controls);}
    rows.push(row);
  }
  group.after(...rows);
}
Hooks.once("init",()=>{
  if(game.system.id!=="dnd5e")return;
  game.settings.register(ID,"language",{name:"Survival & Rest — Language / Idioma / Язык",hint:"Português • English • Español • Русский • Deutsch • Français • Italiano",scope:"client",config:true,type:String,choices:LANGUAGES,default:"en",requiresReload:true});
  Handlebars.registerHelper("asT",tr);
  const setting=(key,label,type,value,extra={})=>game.settings.register(ID,key,{name:tr(label),scope:"world",config:false,type,default:value,...extra});
  game.settings.registerMenu(ID,"survivalSettings",{name:settingText("settings",get("language")),label:settingText("settings",get("language")),icon:"fa-solid fa-sliders",type:SurvivalSettings,restricted:true});
  game.settings.registerMenu(ID,"catalogImport",{name:tr("Importar catálogo"),label:tr("Importar catálogo"),icon:"fa-solid fa-box-open",type:CatalogImport,restricted:true});
  setting("intercept","Abrir painel antes do descanso",Boolean,true);
  setting("grittyRealism","Gritty Realism",Boolean,false);
  setting("nutritionEnabled","Alimentação e bebida",Boolean,true);
  setting("nutritionExhaustion","Exaustão por privação",Boolean,false);
  setting("groupRest","Descanso do grupo (regra opcional)",Boolean,true);
  setting("shortSupplies","Consumir provisões no descanso curto",Boolean,false);
  setting("stressEnabled","Habilitar estresse (regra opcional)",Boolean,true);
  setting("stressShort","Estresse no descanso curto",Boolean,false);
  setting("intoxEnabled","Embriaguez",Boolean,true);
  setting("stressEffects","Aplicar efeitos de estresse",Boolean,true);
  setting("intoxEffects","Aplicar efeitos de embriaguez",Boolean,true);
  setting("intoxShortRecovery","Embriaguez recuperada no descanso curto",Number,INTOX_RECOVERY.short,{range:{min:0,max:20,step:1}});
  setting("intoxLongRecovery","Embriaguez recuperada no descanso longo",Number,INTOX_RECOVERY.long,{range:{min:0,max:20,step:1}});
  setting("stressCap","Limite de estresse",Number,12,{range:{min:12,max:30,step:1}});
  setting("relief","Estresse recuperado em descanso seguro",Number,1,{range:{min:0,max:12,step:1}});
  setting("exhaustionThreshold","Estresse por nível de exaustão (0 = desativado)",Number,0,{range:{min:0,max:12,step:1}});
  setting("campEnabled","Acampamento (regra opcional)",Boolean,false);
  setting("campScreen","Tela do acampamento para todos",Boolean,true,{onChange:()=>refreshCamp()});
  setting("campActivities","Atividades por personagem",Number,1,{range:{min:1,max:3,step:1},onChange:()=>refreshCamp()});
  setting("campWeather","Clima no acampamento",Boolean,true);
  setting("campShelter","Abrigo no acampamento",Boolean,true);
  setting("campCooking","Cozinha no acampamento",Boolean,true);
  setting("campWatch","Vigília no acampamento",Boolean,true);
  setting("campRequests","Pedidos no acampamento",Boolean,true);
  setting("campReductionCap","Limite de redução de estresse por descanso",Number,3,{range:{min:0,max:12,step:1}});
  setting("campIncreaseCap","Limite de aumento de estresse por descanso",Number,3,{range:{min:0,max:12,step:1}});
  game.settings.register(ID,"campState",{scope:"world",config:false,type:Object,default:defaultCamp(),onChange:refreshCamp});
  game.settings.register(ID,"campScene",{scope:"world",config:false,type:Object,default:defaultScene(),onChange:refreshCamp});
  setting("environment","Ambiente padrão",String,"safe",{choices:Object.fromEntries(Object.entries(environmentLabels).map(([k,v])=>[k,tr(v)]))});
  Hooks.on("dnd5e.preShortRest",(a,c)=>intercept("short",a,c));
  Hooks.on("dnd5e.preLongRest",(a,c)=>intercept("long",a,c));
  Hooks.on("dnd5e.preRestCompleted",applyPlan);
  Hooks.on("updateActor",(actor,changes,_options,userId)=>{
    if(userId!==game.user.id||!valid(actor))return;
    const expanded=foundry.utils.expandObject(changes),flags=expanded.flags?.[ID];
    if(flags&&(Object.hasOwn(flags,"stress")||Object.hasOwn(flags,"intoxication")))syncIntox(actor).catch(e=>console.error(ID,e));
  });
  Hooks.on("dnd5e.restCompleted",(actor,result,config)=>{
    const plan=plans.get(config?.[MARK]);
    const mine=plan?.actorUuid===actor.uuid&&plan.owner===game.user.id;
    if(mine&&plan.completed)return;
    if(mine){
      plan.completed=true;
      syncIntox(actor).catch(error=>console.error(ID,error));
    }
    const bonus=mine?plan.foodBonus:null;
    if((result?.type??config?.type??(mine?plan.type:undefined))==="long"||bonus){
      syncFoodBonus(actor,bonus).catch(error=>console.error(ID,error));
    }
    if(mine&&plan.campResult){
      Hooks.callAll(ID+".campResolved",actor,{camp:plan.camp,lines:plan.campResult.lines,delta:plan.campResult.delta,type:plan.type});
    }
    if(mine&&(plan.consumed?.food||plan.consumed?.water)){
      Hooks.callAll(ID+".provisionsConsumed",actor,{...plan.consumed,type:plan.type,group:Boolean(plan.group)});
    }
  });
  Hooks.on("preCreateItem",(item,data)=>validateCanteen(item,data));
  Hooks.on("preUpdateItem",(item,changed)=>validateCanteen(item,changed));
  Hooks.on("renderApplicationV2",renderMeters);
  Hooks.on("renderActorSheet",renderMeters);
});
Hooks.once("ready",()=>{if(game.system.id==="dnd5e"){game.modules.get(ID).api={openRest:({actor,type}={})=>openRest(actor,type==="short"?"short":"long").catch(error=>{console.error(ID,error);ui.notifications.error(tr("Não foi possível concluir o descanso."));}),getStress:actor=>valid(actor)?stats(actor).stress:null,getCamp:()=>screened()&&board.state().open?board.camp():normalizeCamp(get("campState")),openCamp:()=>board.show(),relieveStress};board.listen();board.sync();syncWorldEffects().catch(e=>console.error(ID,e));}});
