import {snapshot,read,check} from './ledger.mjs'
import {book,offers,escapeText as esc} from './party-service.mjs'
import {display,scale} from './party-core.mjs'
import {rate} from './currencies.mjs'
const cash=n=>'$'+n.toLocaleString('en-AU',{minimumFractionDigits:2,maximumFractionDigits:2})
export function finances(actor,pending=offers()){
 check(game.user.isGM,'GM only.')
 const s=read(actor),v=snapshot(actor,s)
 const incomplete=v.stacks.includes(null)||!!s.groupLock?.length||!!s.pendingTrade?.length
 const mark=incomplete?' ⚠':''
 const count=actor.isToken?0:pending.filter(o=>o.from===actor.id||o.to===actor.id).length
 return {available:v.available,total:v.total,incomplete,fundsAvailable:cash(v.available)+mark,fundsTotal:cash(v.total)+mark,fundsWeight:+v.lbs.toFixed(5)+' lb'+mark,fundsPending:String(count),hint:[incomplete?'Incomplete totals · review wallet':'Open wallet',...s.accounts.map(a=>a.name+' '+cash(a.cents/100)),...v.stacks.map(e=>e?e.name+' × '+e.count:'Unresolved stack')].join('\n')}
}
export function summary(){
 check(game.user.isGM,'GM only.')
 const b=book(),pending=offers()
 let treasury=0,available=0,held=0
 const warnings=[],balances=[]
 for(const f of b.funds)treasury+=f.n/scale(f.unit)*(f.unit?rate(f.unit.rate):1)
 for(const m of b.members){
 const a=game.actors.get(m.id)
 if(!a){warnings.push(m.name);continue}
 const x=finances(a,pending)
 if(x.incomplete)warnings.push(m.name)
 available+=x.available;held+=x.total
 balances.push(a.name+' · '+x.fundsAvailable+' available · '+x.fundsTotal+' held')
 }
 return {treasury,available,held,total:held+treasury,pending:pending.length,balances,warnings,breakdown:b.funds.map(f=>display(f.n,f.unit)),busy:!!b.work.length}
}
export function overview(app,root){
 const top=root.querySelector('.gcs-top')
 if(!top||root.querySelector('.gwa-overview')||!game.user.isGM||!game.actors||!game.messages)return
 const x=summary(),box=document.createElement('details')
 box.className='gwa-overview'
 box.open=!!app.gwaExpanded
 box.ontoggle=()=>{app.gwaExpanded=box.open}
 const warning=x.busy?'Settlement in progress':x.warnings.length?'Incomplete · '+x.warnings.join(', '):''
 const cell=(name,value,tip)=>`<button type="button" title="${esc(tip)}"><small>${name}</small><b>${value}</b></button>`
 box.innerHTML=`<summary>Party finances · ${cash(x.treasury)} in treasury ${warning?'⚠ '+esc(warning):''}</summary><div>${cell('Treasury',cash(x.treasury),x.breakdown.join('\n'))}${cell('PCs available',cash(x.available),x.balances.join('\n'))}${cell('PC holdings',cash(x.held),x.balances.join('\n'))}${cell('Combined',cash(x.total),'Personal holdings plus party treasury')}${cell('Pending',x.pending,'Open transfer requests')}</div>`
 box.onclick=e=>{if(e.target.closest('button'))root.querySelector('.gwa-party-open')?.click()}
 top.after(box)
}
