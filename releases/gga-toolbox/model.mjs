export const ID='gga-toolbox'
const items=[]
function moduleTools(mod,group,tools){
 for(const [key,label,icon,method='open',native='',gm=false,info='',args=[]] of tools){
 items.push({id:mod+'.'+key,mod,group,label,icon:'fa-solid fa-'+icon,method,native,gm,info,args})
 }
}
moduleTools('gga-ammo-resource-assistant','Character',[
 ['ammo','Ammunition','bullseye','open','gga-ammo-resource-assistant',false,'Weapons and resources']])
moduleTools('gga-wallet-assistant','Character',[
 ['wallet','Wallet','wallet','open','gga-wallet-assistant',false,'Balances and coins'],
 ['party','Party funds','people-group','openParty','',false,'Transfers and loot']])
moduleTools('gga-additional-attributes','Character',[
 ['attributes','Attributes','diagram-project','open','gga-additional-attributes',false,'Character and pools',[{tab:'character'}]]])
moduleTools('gga-vitality-reserve','Character',[['vr','Vitality Reserve','heart-pulse']])
moduleTools('gga-casting-assistant','Magic',[
 ['cast','Casting','book-open','open','gga-casting-assistant',false,'Spells and powers'],
 ['grimoire','Grimoire','book','grimoire','gga-casting-assistant-grimoire'],
 ['designer','Spell designer','wand-magic-sparkles','designer'],
 ['resources','Casting resources','flask','resources'],
 ['effects','Active spells','hourglass-half','activeEffects']])
moduleTools('gga-buff-effect-assistant','Combat',[
 ['effects','Active effects','list-check','showEffects','gga-buff-effect-assistant-effects',false,'Review ongoing effects']])
moduleTools('gurps-layered-armour','Combat',[['layers','Armour layers','shield-halved'],['shields','Shields','shield','openShields']])
moduleTools('gurps-manual-add','Combat',[['damage','Manual damage','burst'],['area','Area damage','explosion','openArea'],['frag','Fragmentation','braille','openFragmentation']])
moduleTools('gurps-action-chases','Combat',[['chases','Chases','person-running','open','actionChases']])
moduleTools('gga-gurps-cones','Regions',[
 ['cone','Create cone','bullhorn','openConeDialog','regions:gurpsCone'],
 ['area','Create area','circle','openAreaDialog','regions:gurpsArea'],
 ['save','Save shape','floppy-disk','openSaveShapeDialog','regions:gurpsSaveShape'],
 ['send','Send area damage','calculator','openSendDialog','regions:gurpsAreaDamage']])
moduleTools('gga-gm-control-sheet','Game Master',[['control','GM Control Sheet','clipboard-list','open','gga-gm-control-sheet',true,'Roster and group checks']])
moduleTools('gga-buff-effect-assistant','Game Master',[['buff','Apply effects','wand-sparkles','open','gga-buff-effect-assistant',true,'Bonuses, penalties and presets']])
moduleTools('gga-initiative-assistant','Game Master',[['init','Initiative','list-ol','open','',true,'Configure turn order'],['start','Quick combat','flag-checkered','start','',true,'Confirm before starting combat']])
moduleTools('gga-additional-attributes','Game Master',[['definitions','Define attributes','sliders','open','',true,'Campaign designer',[{tab:'campaign'}]]])
export const builtins=items
export const defaults=()=>({version:1,toolbar:'pinned',favourites:[],hidden:[],canvas:[],order:[],groups:[],mode:'compact',size:'medium',columns:3,labels:'names',active:true,stars:false,pin:false})
export function move(ids,id,index){
 const copy=ids.filter(x=>x!==id)
 copy.splice(Math.max(0,Math.min(copy.length,index)),0,id);return copy
}
export function sorted(all,order){
 return [...new Set([...order.filter(x=>all.includes(x)),...all])]
}
export function arrange(items,p,gm,edit=false){
 const allowed=items.filter(x=>(gm||!x.gm)&&(edit||!p.hidden.includes(x.id)&&(!p.stars||p.favourites.includes(x.id))))
 const list=sorted(allowed.map(x=>x.id),p.order).map(id=>allowed.find(t=>t.id===id))
 const groups=sorted(list.map(x=>x.group),p.groups)
 return [...(edit?[]:['Favourites']),...groups].map(name=>({name,tools:list.filter(x=>name==='Favourites'?p.favourites.includes(x.id):x.group===name&&(edit||!p.favourites.includes(x.id)))})).filter(g=>g.tools.length)
}
export function compare(a,b){
 const parse=x=>String(x).split('-')[0].split('.').map(Number)
 const x=parse(a),y=parse(b)
 if([...x,...y].some(v=>!Number.isFinite(v)))return 0
 for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]??0)-(y[i]??0);if(d)return Math.sign(d)}
 return Number(String(b).includes('-'))-Number(String(a).includes('-'))
}
export function status(entry,game){
 const m=game.modules.get(entry.id)
 if(!m)return {state:'Not installed',active:false,can:false}
 const result={active:!!m.active,can:!!m.active,version:m.version,state:m.active?'Active':'Disabled'}
 const system=Array.from(m.relationships?.systems??[]).find(x=>x.id===game.system.id)
 const gga=system?.compatibility??{}
 const compat=m.compatibility??{}
 const beyond=(v,max)=>!!max&&compare(String(v).split('.').slice(0,String(max).split('.').length).join('.'),max)>0
 const missing=Array.from(m.relationships?.requires??[]).filter(x=>!x.type||x.type==='module').filter(x=>!game.modules.get(x.id)?.active)
 if(beyond(game.version,compat.maximum)||compat.minimum&&compare(game.version,compat.minimum)<0||beyond(game.system.version,gga.maximum)||gga.minimum&&compare(game.system.version,gga.minimum)<0)return {...result,state:'Incompatible',can:false,issue:true}
 if(missing.length)return {...result,state:'Requires '+missing.map(x=>x.id).join(', '),can:false,issue:true}
 if(entry.version&&compare(entry.version,m.version)>0)return {...result,issue:true,state:'Update available'}
 return result
}

export function suppress(t,p){
 return p.toolbar==='only'||(p.toolbar!=='all'&&!p.canvas.includes(t.id))
}
// Catch launchers registered after our scene hook. Only touch known buttons.
export function reconcile(root,tools,p){
 if(!root?.querySelectorAll)return
 const hidden=new Set(tools.filter(t=>t.native&&suppress(t,p)).map(t=>t.native.split(':').pop()))
 for(const button of root.querySelectorAll('[data-tool]')){
 const row=button.parentElement?.matches('li')&&button.parentElement.childElementCount===1?button.parentElement:button
 row.classList.toggle('gga-toolbox-suppressed',hidden.has(button.dataset.tool))
 }
}
export function scene(controls,tools,p,game,launch,toggle){
 const tokens=controls.tokens?.tools
 if(!tokens)return
 tokens[ID]={name:ID,title:'GGA Toolbox',order:90,button:true,visible:true,icon:'fa-solid fa-toolbox',onChange:toggle}
 const order=sorted(tools.map(t=>t.id),p.order)
 for(const t of tools){
 if(t.gm&&!game.user.isGM||!game.modules.get(t.mod)?.active)continue
 const [group,key]=t.native?.includes(':')?t.native.split(':'):['tokens',t.native]
 const original=key&&controls[group]?.tools?.[key]
 if(original?.button&&original.name===key&&original.visible!==false){
 if(suppress(t,p))delete controls[group].tools[key]
 else if(p.toolbar!=='all')original.order=110+order.indexOf(t.id)
 }else if(!key&&p.toolbar!=='only'&&p.canvas.includes(t.id)){
 const name=ID+'-'+t.id
 tokens[name]={name,title:t.label,order:110+order.indexOf(t.id),button:true,icon:t.icon,onChange:()=>launch(t.id)}
 }
 }
}
