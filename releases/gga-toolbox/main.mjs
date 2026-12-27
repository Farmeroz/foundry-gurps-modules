import {ID,defaults,builtins,arrange,status,sorted,move,scene,reconcile} from './model.mjs'
import {catalogue} from './catalogue.mjs'
const App=foundry.applications.api.ApplicationV2
const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const icon=i=>`<i aria-hidden="true" class="${esc(i)}"></i>`
const button=(cmd,title,content=title,key='',attrs='')=>`<button type="button" data-gt="${cmd}" data-key="${esc(key)}" title="${esc(title)}" aria-label="${esc(title)}" ${attrs}>${content}</button>`
const tools=new Map(builtins.map(t=>[t.id,t]))
let win,cache,queue=Promise.resolve()
const prefs=()=>cache??={...defaults(),...structuredClone(game.settings.get(ID,'layout'))}
const items=()=>[...tools.values()]
const meta=id=>catalogue.find(m=>m.id===id)??{id,title:game.modules.get(id)?.title??id}
function usable(t){
 return t&&(!t.gm||game.user.isGM)&&status(meta(t.mod),game).can&&(!t.allowed||t.allowed())&&
 typeof (t.run??game.modules.get(t.mod)?.api?.[t.method])==='function'
}
export async function launch(id){
 const t=tools.get(id)
 try{
 if(!usable(t))throw Error('This tool is unavailable for your role or module version.')
 if(id==='gga-initiative-assistant.start'&&!await foundry.applications.api.DialogV2.confirm({window:{title:'Quick combat'},content:'<p>Run Quick Combat with the current token selection?</p>',defaultYes:false}))return
 if(!usable(t))return
 const result=t.run?t.run():game.modules.get(t.mod).api[t.method](...structuredClone(t.args??[]))
 await result
 if(win?.compact&&!prefs().pin)await win.close()
 }catch(e){ui.notifications.warn(e.message)}
}
export function register(mod,def){
 if(!game.modules.get(mod)?.active||typeof def.key!=='string'||!/^[a-z0-9_-]+$/i.test(def.key)||typeof def.run!=='function'||!def.label)throw Error('Invalid Toolbox registration.')
 const id=mod+'.'+def.key
 if(tools.has(id))throw Error('Tool already registered.')
 tools.set(id,{id,mod,label:String(def.label),group:def.group==='Favourites'?'Other':String(def.group||'Other'),icon:def.icon||'fa-solid fa-puzzle-piece',gm:!!def.gm,info:def.description,run:def.run,allowed:def.allowed})
 if(win?.rendered)win.render({force:true})
 return id
}

async function refreshToolbar(){
 if(!ui.controls?.render)return false
 try{
 await ui.controls.render({reset:true})
 return true
 }catch{return false}
}
function save(next){
 cache=next
 queue=queue.catch(()=>{}).then(()=>game.settings.set(ID,'layout',next)).catch(err=>{cache=null;ui.notifications.error('Toolbox preferences: '+err.message)})
 return queue
}
function options(k,label,values,p){
 return `<label>${label}<select data-layout="${k}">${Object.entries(values).map(([val,name])=>`<option value="${val}" ${String(p[k])===val?'selected':''}>${name}</option>`).join('')}</select></label>`
}
const check=(k,label,p)=>`<label><input type="checkbox" data-layout="${k}" ${p[k]?'checked':''}>${label}</label>`
const control=(action,title,i,key,active)=>button(action,title,icon('fa-solid fa-'+i),key,active===undefined?'':`aria-pressed="${!!active}"`)
function listing(p,edit){
 const available=items().filter(t=>usable(t))
 const groups=arrange(available,p,game.user.isGM,edit)
 return groups.map(({name,tools:list})=>`<section data-block>
 <div class="gt-section" ${edit?`draggable="true" data-group="${esc(name)}"`:''}><strong>${esc(name)}</strong>${edit?control('groupUp','Move group up','arrow-up',name)+control('groupDown','Move group down','arrow-down',name):''}</div>
 <div class="${edit?'gt-stack':'gt-tiles'}">${list.map(t=>{
 const title=esc(t.label),star=p.favourites.includes(t.id)
 const label=icon(t.icon)+`<span>${title}${p.labels==='detail'?`<small>${esc(t.info||meta(t.mod).title)}</small>`:''}</span>`
 return `<div data-match="${esc([name,t.label,t.info,meta(t.mod).title].join(' ').toLowerCase())}" class="gt-entry" draggable="true" data-tool="${esc(t.id)}">
 ${edit?`<i class="fa-solid fa-grip-vertical"></i><span>${icon(t.icon)} ${title}</span>
 ${control('favourites','Favourite','star',t.id,star)}${control('canvas','Individual canvas shortcut','thumbtack',t.id,p.canvas.includes(t.id))}${control('hidden','Show in Toolbox','eye',t.id,!p.hidden.includes(t.id))}${control('up','Move up','chevron-up',t.id)}${control('down','Move down','chevron-down',t.id)}`:
 button('run',t.label,label,t.id,'class="gt-launch"')}
 </div>`
 }).join('')}</div></section>`).join('')
}
function modules(p,filter){
 return catalogue.map(entry=>{
 const m=game.modules.get(entry.id),s=status(entry,game)
 if(p.active&&!s.active||filter==='installed'&&!m||filter==='missing'&&m||filter==='attention'&&!s.issue||filter==='beta'&&!entry.beta)return ''
 const t=items().find(x=>x.mod===entry.id&&usable(x))
 return `<article data-match="${esc((entry.id+' '+entry.title+' '+entry.description).toLowerCase())}">
 <div class="gt-head"><strong>${esc(entry.title)}${entry.beta?' · Beta':''}</strong><span class="gt-state ${s.issue?'attention':s.active?'ok':''}">${esc(s.state)}</span></div>
 <div>${esc(entry.description)}</div>
 <small>${m?'Installed '+esc(m.version)+' · ':''}Catalogue ${esc(entry.version)}${s.active&&s.issue?' · Active':''}</small>
 <div class="gt-row">${t?button('run','Open','Open',t.id):''}
 ${m?.active?button('settings','Find module settings','Settings',entry.id):''}
 <a href="${esc(entry.repository)}" target="_blank" rel="noopener">Details</a>
 ${game.user.isGM&&entry.manifest?button('copy','Copy manifest URL','Copy manifest',entry.id):''}
 ${entry.guide?`<a href="${esc(entry.guide)}" target="_blank" rel="noopener">Guide</a>`:''}</div></article>`
 }).join('')
}
const find=(root,s)=>root.querySelector(s)
function filterList(root,value){
 let count=0
 for(const row of root.querySelectorAll('[data-match]')){
 row.hidden=!row.dataset.match.includes(value.trim().toLowerCase())
 if(!row.hidden)count++
 }
 for(const group of root.querySelectorAll('[data-block]'))group.hidden=!group.querySelector('[data-match]:not([hidden])')
 find(root,'.gt-empty').hidden=!!count
}
function reorder(p,group,id,dest){
 const key=group?'groups':'order'
 const all=items().filter(t=>usable(t)&&(!t.gm||game.user.isGM))
 const slot=group?all.map(t=>t.group):all.filter(t=>t.group===tools.get(id)?.group).map(t=>t.id)
 const list=sorted(slot,p[key])
 if(!list.includes(id))return
 const index=typeof dest==='number'?list.indexOf(id)+dest:list.indexOf(dest)
 if(index<0||index>=list.length)return
 const next=move(list,id,index)
 p[key]=[...next,...p[key].filter(v=>!list.includes(v))]
}
export class Toolbox extends App{
 static DEFAULT_OPTIONS={id:ID,classes:['gt-app'],window:{title:'GGA Toolbox',icon:'fa-solid fa-toolbox',resizable:true},position:{width:560,height:620}}
 tab='tools';search='';filter='all';compact=false;changed=false
 async _renderHTML(){
 const p=prefs(),edit=this.tab==='edit',catalog=this.tab==='modules',small=this.compact
 const root=document.createElement('div')
 root.className='gt-body gt-'+p.size+' gt-'+p.labels+(small?' gt-compact':'')
 root.style.setProperty('--gt-cols',small?(p.labels==='icons'?4:1):p.columns)
 const menu=(id,name)=>button('tab',name,name,id,'aria-pressed="'+(this.tab===id)+'"')
 root.innerHTML=`<nav class="gt-row">${small?button('full','Full panel',icon('fa-solid fa-expand')+' Full panel'):menu('tools','Tools')+menu('modules','Modules')+menu('edit','Edit layout')+control('compact','Compact launcher','compress','')}
 ${control('pin','Keep launcher open','thumbtack','',p.pin)}</nav>
 ${edit?`<div class="gt-options">
 ${options('toolbar','Toolbar buttons',{only:'Toolbox only',pinned:'Toolbox + pinned',all:'Show all'},p)}
 </div><small>Choose which supported module buttons appear alongside Toolbox. Pins are saved in every mode.</small>
 <div class="gt-options">
 ${options('mode','Open as',{compact:'Compact',panel:'Full panel'},p)}
 ${options('labels','Labels',{icons:'Icons only',names:'Names',detail:'Details'},p)}
 ${options('size','Size',{small:'Small',medium:'Medium',large:'Large'},p)}
 ${options('columns','Columns',{1:1,2:2,3:3,4:4,5:5},p)}</div>
 <small>Drag rows within a group or drag group titles. Star a favourite, pin a canvas shortcut, or toggle visibility with the eye. Toolbar changes apply immediately.</small>`:
 `<div class="gt-search"><input type="search" placeholder="Search ${catalog?'modules':'tools'}" aria-label="Search" value="${esc(this.search)}">
 ${catalog?check('active','Active only',p):check('stars','Favourites',p)}</div>`}
 ${catalog?`<div class="gt-row">${options('filter','Show',{all:'All modules',installed:'Installed',missing:'Not installed',attention:'Needs attention',beta:'Beta'},this)}${game.user.isGM?button('manage','Manage modules') :''}</div><small>Versions compared with this Toolbox release. No background downloads.</small>`:''}
 <div class="gt-content">${catalog?modules(p,this.filter):listing(p,edit)}
 <p class="gt-empty">${catalog?'No matching modules.':p.stars&&!edit?'No matching favourites. Star tools in Edit layout.':'No matching tools. Check Modules or Edit layout.'}</p></div>
 <footer class="gt-row">${edit?button('reset','Reset layout')+button('tab','Done','Done','tools'):small?button('full','Edit layout','Edit layout','edit')+button('full','Modules','Modules','modules')+button('close','Close'):'<small>Drag a tool to the macro hotbar for quick access.</small>'}
 ${this.changed?button('reload','Reload for canvas changes','Reload UI'):''}</footer>`
 filterList(root,edit?'':this.search)
 const rerender=async next=>{
 const top=find(root,'.gt-content').scrollTop
 if(next){
 const old=prefs()
 const refresh=['toolbar','canvas','order','groups'].some(k=>JSON.stringify(old[k])!==JSON.stringify(next[k]))
 await save(next)
 if(refresh)this.changed=!await refreshToolbar()
 }
 if(this.rendered){await this.render({force:true});const scroll=this.element.querySelector('.gt-content');if(scroll)scroll.scrollTop=top}
 }
 root.oninput=e=>{if(e.target.type==='search'){this.search=e.target.value;filterList(root,this.search)}}
 root.onchange=e=>{
 const k=e.target.dataset.layout;if(!k)return
 const n=structuredClone(prefs())
 if(k==='filter'){this.filter=e.target.value;if(['missing','attention','all'].includes(this.filter))n.active=false}
 else n[k]=e.target.type==='checkbox'?e.target.checked:k==='columns'?Number(e.target.value):e.target.value
 if(k==='active'&&n.active)this.filter='all'
 rerender(n)
 }
 root.onclick=async e=>{
 const b=e.target.closest('[data-gt]');if(!b)return
 e.preventDefault()
 const {gt:cmd,key}=b.dataset,n=structuredClone(prefs())
 try{
 if(cmd==='run')return launch(key)
 if(cmd==='close')return this.close()
 if(cmd==='reload'){await queue;return window.location.reload()}
 if(cmd==='manage'&&game.user.isGM)return new foundry.applications.sidebar.apps.ModuleManagement().render({force:true})
 if(cmd==='settings'){
 const sheet=game.settings.sheet
 await sheet.render({force:true})
 const el=sheet.element?.[0]??sheet.element
 const category=el?.querySelector('[data-tab="'+key+'"]')
 if(category?.matches('a,button'))category.click()
 else if(category)category.scrollIntoView({block:'start'})
 else ui.notifications.info('Look for '+meta(key).title+' in Configure Settings.')
 return
 }
 if(cmd==='copy'){const url=meta(key).manifest;try{await navigator.clipboard.writeText(url);ui.notifications.info('Manifest URL copied.')}catch{await foundry.applications.api.DialogV2.prompt({window:{title:'Manifest URL'},content:'<input readonly value="'+esc(url)+'">'})}return}
 if(cmd==='tab'||cmd==='full'||cmd==='compact'){
 this.search='';this.tab=key||'tools'
 if(cmd!=='tab'){this.compact=cmd==='compact';this.setPosition({width:this.compact?328:610,height:this.compact?520:660})}
 return rerender()
 }
 if(cmd==='reset'){
 if(!await foundry.applications.api.DialogV2.confirm({window:{title:'Reset personal Toolbox layout'},content:'<p>Restore default layout and shortcuts for this user?</p>',defaultYes:false}))return
 this.changed=true;return rerender(defaults())
 }
 if(cmd==='pin')n.pin=!n.pin
 if(['favourites','canvas','hidden'].includes(cmd)){
 n[cmd]=n[cmd].includes(key)?n[cmd].filter(t=>t!==key):[...n[cmd],key]
 
 }
 if(['up','down','groupUp','groupDown'].includes(cmd)){reorder(n,cmd.startsWith('group'),key,cmd.toLowerCase().endsWith('up')?-1:1);this.changed=true}
 return rerender(n)
 }catch(error){ui.notifications.warn(error.message)}
 }
 root.ondragstart=e=>{
 const row=e.target.closest('[data-tool],[data-group]');if(!row)return
 const {group,tool}=row.dataset
 e.dataTransfer.setData('text/plain',JSON.stringify({type:edit?'GGALayout':'GGAToolbox',group,tool}))
 }
 if(edit){
 root.ondragover=e=>e.preventDefault()
 root.ondrop=e=>{
 e.preventDefault();let data
 try{data=JSON.parse(e.dataTransfer.getData('text/plain'))}catch{return}
 if(data.type!=='GGALayout')return
 const key=data.group?'group':'tool',dest=e.target.closest('[data-'+key+']')?.dataset[key];if(!dest)return
 const next=structuredClone(prefs());reorder(next,!!data.group,data[key],dest);this.changed=true;rerender(next)
 }
 }
 return root
 }
 _replaceHTML(result,content){content.replaceChildren(result)}
 _onClose(opts){if(win===this)win=null;super._onClose(opts)}
}
export function open(tab='tools',compact=false){
 win??=new Toolbox()
 win.tab=tab;win.compact=compact&&tab==='tools';win.search=''
 win.render({force:true,position:{width:win.compact?328:610,height:win.compact?520:660}})
 if(win.rendered){if(win.minimized)win.maximize();win.bringToFront()}
 return win
}
function toggle(){if(win?.rendered&&!win.minimized)return win.close();return open('tools',prefs().mode==='compact')}
class Layout extends App{async render(){return open('edit')}}
async function hotbar(data,slot){
 const t=tools.get(data.tool)
 if(!usable(t))throw Error('That tool is unavailable.')
 const command='game.modules.get("gga-toolbox")?.api?.launch('+JSON.stringify(t.id)+');'
 let macro=game.macros.find(m=>m.isOwner&&m.type==='script'&&m.command===command)
 if(!macro)macro=await (globalThis.Macro??foundry.documents.Macro).create({name:t.label,type:'script',command,img:'modules/gga-toolbox/toolbox.svg'})
 if(macro)await game.user.assignHotbarMacro(macro,slot)
}
Hooks.once('init',()=>{
 game.settings.register(ID,'layout',{name:'My Toolbox',scope:'user',config:false,type:Object,default:defaults()})
 game.settings.registerMenu(ID,'edit',{name:'GGA Toolbox',label:'Edit layout',icon:'fa-solid fa-toolbox',restricted:false,type:Layout})
 game.keybindings.register(ID,'launcher',{name:'Toggle Toolbox',editable:[],onDown:()=>{toggle();return true}})
 game.keybindings.register(ID,'panel',{name:'Open full Toolbox',editable:[],onDown:()=>{open();return true}})
 game.modules.get(ID).api={open,launch,register}
})
Hooks.on('getSceneControlButtons',controls=>{if(controls.tokens?.tools)controls.tokens.tools[ID]={name:ID,title:'GGA Toolbox',icon:'fa-solid fa-toolbox',button:true,order:90,visible:true,onChange:toggle}})
Hooks.once('setup',()=>{
 Hooks.on('getSceneControlButtons',controls=>scene(controls,items().filter(usable),prefs(),game,launch,toggle))
})
Hooks.on('renderSceneControls',(_app,el)=>reconcile(el?.[0]??el,items().filter(usable),prefs()))
Hooks.once('ready',()=>{
 Hooks.callAll('ggaToolboxReady',game.modules.get(ID).api)
 if(ui.controls?.rendered)void refreshToolbar()
})
Hooks.on('hotbarDrop',(_bar,data,slot)=>{
 if(data?.type!=='GGAToolbox')return
 hotbar(data,slot).catch(e=>ui.notifications.warn(e.message));return false
})
