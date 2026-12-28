// Tela do acampamento: abre para todos quando o mestre inicia o descanso longo do grupo.
import {STATIONS,normalizeScene,placesAt,reduce,deriveCamp,campDeltaFor,stationDc,forageYield} from "./scene.mjs";
import {normalizeCamp,shelterLevel,cookTier,watchTurns,hasFire,WATCH_TURNS,MAX_REQUESTS} from "./camp.mjs";

export function createCampScreen({ID,Base,get,tr,labels,toggles,caps,signed,onContinue,onEnd}){
  const CHANNEL="module."+ID;
  const state=()=>normalizeScene(get("campScene")),camp=()=>deriveCamp(get("campState"),get("campScene"));
  const limit=()=>Math.min(3,Math.max(1,Math.trunc(Number(get("campActivities")))||1));
  const find=uuid=>game.actors.find(a=>a.uuid===uuid);
  const context=user=>({gm:user.isGM,limit:limit(),owns:uuid=>{const a=find(uuid);return !!a&&(user.id===game.user.id?a.isOwner:a.testUserPermission(user,"OWNER"));}});
  const problems={denied:"Você não pode fazer isso agora.",closed:"O acampamento foi encerrado.",paused:"O mestre pausou as atividades do acampamento.",locked:"O teste já foi feito; só o mestre pode mover este personagem.",limit:"Este personagem já usou todas as atividades.",known:"Este personagem já está no acampamento."};
  let screen=null,dismissed=null,lastPhase="camp",queue=Promise.resolve();

  const apply=(op,user)=>queue=queue.catch(()=>{}).then(async()=>{
    const result=reduce(get("campScene"),op,context(user));
    if(result.error||JSON.stringify(result.scene)===JSON.stringify(state()))return;
    await game.settings.set(ID,"campScene",result.scene);
  }).catch(error=>console.error(ID,error));
  function dispatch(op){
    const {error}=reduce(get("campScene"),op,context(game.user));
    if(error){ui.notifications.warn(tr(problems[error]));return Promise.resolve(false);}
    const master=game.users.activeGM;
    if(!master){ui.notifications.warn(tr("O mestre precisa estar conectado."));return Promise.resolve(false);}
    if(master.id===game.user.id)return apply(op,game.user).then(()=>true);
    game.socket.emit(CHANNEL,{action:"camp",userId:game.user.id,op});
    return Promise.resolve(true);
  }
  function listen(){
    game.socket?.on(CHANNEL,(message,sender)=>{
      if(message?.action!=="camp"||game.users.activeGM?.id!==game.user.id)return;
      const user=game.users.get(typeof sender==="string"?sender:message.userId);
      if(user)apply(message.op,user);
    });
  }
  async function rollFor(actor,station){
    const spec=station==="alert"?{skill:"prc"}:STATIONS[station].roll;
    const rolls=spec.tool&&actor.system.tools?.[spec.tool]?await actor.rollToolCheck({tool:spec.tool}):await actor.rollSkill({skill:spec.skill});
    const value=(Array.isArray(rolls)?rolls[0]:rolls)?.total;
    return Number.isFinite(value)?value:null;
  }
  function outcomeText(station,value,c,s){
    if(value===null)return "";
    const dc=stationDc(station,s.environment);
    if(station==="tent")return tr(labels.shelter[shelterLevel({...c,shelter:c.hasTent&&c.hasFirewood?2:1,shelterRoll:value},s.environment)]);
    if(station==="cook")return hasFire(c,shelterLevel(c,s.environment))?tr(labels.cook[cookTier(value)]):tr("Sem fogo");
    if(station==="hunt")return "+"+forageYield(value,dc)+" "+tr("Comida");
    return tr(value>=dc?"Sucesso":"Falha");
  }

  class CampScreen extends Base{
    static DEFAULT_OPTIONS={id:"arkhron-survival-camp",classes:["as-app","as-camp-app"],window:{title:"Survival & Rest",resizable:true,icon:"fa-solid fa-campground"},position:{width:1080,height:"auto"}};
    static PARTS={main:{template:"modules/"+ID+"/templates/camp.hbs"}};
    get title(){return tr("Acampamento");}
    async _prepareContext(){
      const s=state(),c=camp(),on=toggles(),gm=game.user.isGM,ctx=context(game.user),max=limit(),level=on.shelter?shelterLevel(c,s.environment):0;
      const attack=s.phase==="attack",guards=placesAt(s,"guard").map(p=>p.uuid);
      const rollable=k=>!!STATIONS[k].roll&&on[STATIONS[k].toggle]!==false;
      const pieces=[...s.people.map(uuid=>({uuid,guest:false})),...s.guests.map(uuid=>({uuid,guest:true}))].flatMap(({uuid,guest})=>{
        const actor=find(uuid);if(!actor)return [];
        const control=gm||!guest&&ctx.owns(uuid),alert=s.alert.find(a=>a.uuid===uuid),delta=guest?0:campDeltaFor(c,s.environment,uuid,on,caps());
        const activities=s.places.filter(p=>p.uuid===uuid).map(p=>({station:p.station,label:tr(STATIONS[p.station].label),total:p.total,result:outcomeText(p.station,p.total,c,s),dc:rollable(p.station)?stationDc(p.station,s.environment):null,
          roll:control&&rollable(p.station)&&p.total===null&&s.phase==="camp",craft:p.station==="craft"&&control&&!!game.modules.get("arkhron-crafting")?.active,remove:control&&(gm||p.total===null&&s.phase==="camp")}));
        return [{uuid,guest,name:actor.name,img:actor.img,control,movable:control&&(gm||s.phase==="camp"),activities,idle:!activities.length,more:activities.length>0&&activities.length<max,delta:signed(delta),up:delta>0,down:delta<0,
          alertTotal:alert?.total??null,alertRoll:attack&&control&&guards.includes(uuid)&&!alert}];
      });
      const byId=new Map(pieces.map(p=>[p.uuid,p]));
      const stations=Object.entries(STATIONS).map(([id,st])=>({id,...st,label:tr(st.label),pieces:placesAt(s,id).flatMap(p=>byId.has(p.uuid)?[{...byId.get(p.uuid),total:p.total}]:[])}));
      return {gm,stations,pieces,max,many:max>1,attack,supplies:s.phase==="supplies",moves:s.moves,image:"modules/"+ID+"/assets/camp-scene.webp",
        guards:guards.map(u=>byId.get(u)?.name).filter(Boolean).join(", "),sleeping:placesAt(s,"sleep").map(p=>byId.get(p.uuid)?.name).filter(Boolean).join(", "),
        chips:[{icon:"fa-shield-halved",text:tr(labels.environment[s.environment])},...(on.weather?[{icon:"fa-cloud-sun-rain",text:tr(labels.weather[c.weather])}]:[]),...(on.shelter?[{icon:"fa-campground",text:tr(labels.shelter[level])}]:[]),
          ...(on.watch?[{icon:"fa-eye",text:tr("Turnos cobertos")+": "+watchTurns(c)+" / "+WATCH_TURNS}]:[]),...(c.foraged?[{icon:"fa-drumstick-bite",text:"+"+c.foraged+" "+tr("Comida")}]:[]),...(c.hidden?[{icon:"fa-leaf",text:tr("Acampamento escondido")}]:[])],
        camp:c,on,maxRequests:MAX_REQUESTS,environments:Object.entries(labels.environment).map(([id,l])=>({id,label:tr(l),selected:id===s.environment})),weathers:Object.entries(labels.weather).map(([id,l])=>({id,label:tr(l),selected:id===c.weather})),
        candidates:gm?game.actors.filter(a=>["npc","character"].includes(a.type)&&!byId.has(a.uuid)).map(a=>({uuid:a.uuid,name:a.name})).sort((a,b)=>a.name.localeCompare(b.name)):[]};
    }
    _onRender(...args){
      super._onRender(...args);
      const root=this.element.querySelector(".as-camp"),pieceOf=e=>e.target.closest?.("[data-piece]"),stationOf=t=>t?.closest?.("[data-station]")?.dataset.station;
      const paint=()=>{for(const el of root.querySelectorAll("[data-piece]"))el.classList.toggle("picked",el.dataset.piece===this.picked?.uuid);root.classList.toggle("placing",!!this.picked);};
      const move=(piece,station)=>{this.picked=null;paint();dispatch({type:"place",uuid:piece.uuid,station,from:piece.from});};
      let drag=null,suppress=false;
      root.addEventListener("pointerdown",e=>{
        const el=pieceOf(e);if(!el||el.dataset.movable!=="true"||e.button)return;
        suppress=false;drag={el,uuid:el.dataset.piece,from:el.dataset.from||undefined,x:e.clientX,y:e.clientY,ghost:null};
        try{root.setPointerCapture(e.pointerId);}catch{/* ponteiro sintético */}
      });
      root.addEventListener("pointermove",e=>{
        if(!drag)return;
        if(!drag.ghost){
          if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
          drag.ghost=document.createElement("img");drag.ghost.src=drag.el.querySelector("img").src;drag.ghost.className="as-camp-ghost";document.body.append(drag.ghost);root.classList.add("placing");this.dragging=true;
        }
        drag.ghost.style.left=e.clientX+"px";drag.ghost.style.top=e.clientY+"px";
        const over=stationOf(document.elementFromPoint(e.clientX,e.clientY));
        for(const el of root.querySelectorAll(".as-station"))el.classList.toggle("over",el.dataset.station===over);
      });
      const drop=(e,cancel)=>{
        if(!drag)return;const d=drag;drag=null;
        if(!d.ghost)return;
        d.ghost.remove();suppress=true;setTimeout(()=>suppress=false,0);this.dragging=false;root.classList.remove("placing");
        for(const el of root.querySelectorAll(".as-station.over"))el.classList.remove("over");
        const target=cancel?null:document.elementFromPoint(e.clientX,e.clientY),station=stationOf(target);
        if(station)move(d,station);
        else if(d.from&&target?.closest?.("[data-tray]"))dispatch({type:"remove",uuid:d.uuid,station:d.from});
        if(this.stale){this.stale=false;this.render();}
      };
      root.addEventListener("pointerup",e=>drop(e,false));root.addEventListener("pointercancel",e=>drop(e,true));
      root.addEventListener("click",async e=>{
        if(suppress)return;
        const hit=k=>e.target.closest("["+k+"]"),button=e.target.closest("button");
        if(button?.disabled)return;
        const row=e.target.closest("[data-card]"),uuid=row?.dataset.card;
        const target=document.elementFromPoint?.(e.clientX,e.clientY);
        const el=pieceOf(e)??(e.detail?target?.closest?.("[data-piece]"):null);
        if(hit("data-roll")){
          const station=hit("data-roll").dataset.roll,actor=find(uuid);button.disabled=true;
          try{const value=await rollFor(actor,station);if(value!==null)await dispatch(station==="alert"?{type:"alert",uuid,total:value}:{type:"roll",uuid,station,total:value});}
          catch(error){console.error(ID,error);}
          finally{button.disabled=false;}
        }else if(hit("data-remove"))dispatch({type:"remove",uuid,station:hit("data-remove").dataset.remove});
        else if(hit("data-craft")){const api=game.modules.get("arkhron-crafting")?.api;(game.user.isGM?api?.open:api?.openQueue)?.();}
        else if(hit("data-unguest"))dispatch({type:"removeGuest",uuid});
        else if(hit("data-gm"))await this.#master(hit("data-gm").dataset.gm,root);
        else if(el&&el.dataset.movable==="true"){this.picked=this.picked?.uuid===el.dataset.piece?null:{uuid:el.dataset.piece,from:el.dataset.from||undefined};paint();}
        else{const station=stationOf(e.target)??(e.detail?stationOf(target):undefined);if(station&&this.picked)move(this.picked,station);}
      });
      if(game.user.isGM){
        root.addEventListener("change",async e=>{
          const el=e.target;
          if(el.name==="sceneEnvironment")return dispatch({type:"environment",environment:el.value});
          if(!el.dataset.camp)return;
          const base=normalizeCamp(get("campState")),value=el.type==="checkbox"?el.checked:el.type==="number"?Number(el.value):el.value;
          await game.settings.set(ID,"campState",normalizeCamp({...base,[el.dataset.camp]:value}));
        });
        root.addEventListener("dragover",e=>e.preventDefault());
        root.addEventListener("drop",e=>{
          let data;try{data=JSON.parse(e.dataTransfer.getData("text/plain"));}catch{return;}
          if(data?.type!=="Actor")return;e.preventDefault();e.stopPropagation();
          if(find(data.uuid))dispatch({type:"addGuest",uuid:data.uuid});else ui.notifications.warn(tr("Importe o ator para o mundo antes de trazê-lo."));
        });
      }
      paint();
    }
    async #master(action,root){
      const sure=content=>foundry.applications.api.DialogV2.confirm({window:{title:tr("Acampamento")},content:"<p>"+tr(content)+"</p>",rejectClose:false});
      if(action==="guest"){const uuid=root.querySelector("[name=guest]").value;if(uuid)await dispatch({type:"addGuest",uuid});}
      if(action==="attack")await dispatch({type:"phase",phase:"attack"});
      if(action==="resolved")await dispatch({type:"phase",phase:"camp"});
      if(action==="relocate"&&await sure("Realocar desfaz as atividades e os testes. Continuar?"))await dispatch({type:"relocate"});
      if(action==="continue"){await dispatch({type:"phase",phase:"supplies"});await this.close();await onContinue();}
      if(action==="end"&&await sure("Encerrar o descanso sem aplicar nada?")){await dispatch({type:"close"});await onEnd();}
    }
    refresh(){if(this.dragging){this.stale=true;return;}this.render();}
    async close(options={}){
      if(!options.sync&&state().open)dismissed=state().id;
      if(screen===this)screen=null;
      document.querySelectorAll(".as-camp-ghost").forEach(el=>el.remove());
      const result=await super.close(options);
      launcher();return result;
    }
  }
  let returnButton=null;
  // Botão flutuante para quem fechou a janela enquanto o acampamento continua.
  function launcher(){
    if(!state().open||screen){returnButton?.remove();returnButton=null;return;}
    if(returnButton)return;
    returnButton=document.createElement("button");returnButton.id="arkhron-survival-camp-launcher";returnButton.type="button";
    const icon=document.createElement("i");icon.className="fa-solid fa-campground";returnButton.append(icon," "+tr("Voltar ao acampamento"));
    returnButton.addEventListener("click",show);document.body.append(returnButton);
  }
  function show(){
    dismissed=null;
    if(!state().open)return;
    if(screen){screen.bringToFront?.();return;}
    const width=Math.round(Math.max(520,Math.min(1080,window.innerWidth-40,(window.innerHeight-300)*1.8)));
    screen=new CampScreen({position:{width,height:"auto"}});
    launcher();
    Promise.resolve(screen.render({force:true})).catch(error=>{console.error(ID,error);screen=null;launcher();});
  }
  // Chamado quando a cena, o acampamento ou uma regra muda, em todos os computadores.
  function sync(){
    const s=state();
    if(!s.open){dismissed=null;lastPhase="camp";const open=screen;screen=null;open?.close({sync:true});launcher();return;}
    if(s.phase==="attack"&&lastPhase!=="attack")dismissed=null;
    lastPhase=s.phase;
    if(screen){if(screen.rendered)screen.refresh();}
    else if(dismissed!==s.id)show();
    launcher();
  }
  return {state,camp,dispatch,listen,show,sync};
}
