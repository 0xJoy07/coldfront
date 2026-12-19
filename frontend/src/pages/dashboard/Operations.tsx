import { useState } from 'react'
import { areas, items, matches, remaining, states, type Data } from '@/lib/demo'
import { routes } from '@/routes'
import type { UserRole } from '@/lib/auth'

export default function Operations({data,save,path,role}:{path:string,data:Data,save:(next:Data)=>void,role:UserRole}) {
  const [query,setQuery]=useState('')
  const [status,setStatus]=useState('')
  const inventory=path===routes.inventory
  const requests=path===routes.needs
  const pickup=path===routes.matches
  const admin=role==='ADMIN'
  const volunteer=role==='VOLUNTEER'
  const canAdd=admin || (requests ? role==='SHELTER_MANAGER' : role==='COLLECTION_MANAGER')
  const scope=areas
  const {bundles,needs}=data
  const test=(text:string)=>text.toLowerCase().includes(query.trim().toLowerCase())
  const rows=bundles.filter(b=>{
    const dest=needs.find(n=>n.id===b.need)
    return (inventory || (pickup ? matches(b,data).length>0 : !!dest)) &&
      (!status || status===b.status) && test([b.id,b.item,b.area,dest?.area].join(' '))
  })
  const shown=needs.filter(n=>test([n.id,n.item,n.area].join(' ')))
  return <>
    {canAdd && (requests || inventory) && <form className="panel flex flex-wrap items-end gap-4" onSubmit={e=>{
      e.preventDefault()
      const form=new FormData(e.currentTarget)
      const area=String(form.get('area')), item=String(form.get('item')), qty=Number(form.get('qty'))
      if(!scope.includes(area)||!items.includes(item)||!Number.isInteger(qty)||qty<1||qty>999) return
      if(requests){
        const urgent=form.has('urgent')
        const found=needs.find(n=>n.area===area && n.item===item)
        save({...data,needs:found ? needs.map(n=>n===found?{...n,qty,urgent}:n) : [...needs,{id:needs.length+1,area,item,qty,urgent}]})
      } else save({...data,bundles:[{id:101+bundles.length,area,item,qty,status:'Available'},...bundles]})
      e.currentTarget.reset()
    }}>
      <h2 className="w-full">{requests?'Update total requested, including deliveries':'Register a bundle'}</h2>
      <label>Area<select name="area">{scope.map(a=><option key={a}>{a}</option>)}</select></label>
      <label>Category<select name="item">{items.map(a=><option key={a}>{a}</option>)}</select></label>
      <label>Quantity<input name="qty" required type="number" min="1" max="999"/></label>
      {requests && <label><input type="checkbox" name="urgent"/> Urgent</label>}
      <button className="action">{requests?'Save request':'Add bundle'}</button>
    </form>}
    <div className="panel">
      <div className="flex flex-wrap gap-3">
        <input type="search" aria-label="Search" placeholder="Search ID, item or area" value={query} onChange={e=>setQuery(e.target.value)}/>
        {!requests && !pickup && <select aria-label="Status" value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="">All statuses</option>{states.slice(inventory?0:1).map(s=><option key={s}>{s}</option>)}
        </select>}
      </div>
      {requests ? shown.map(n=>{
        const left=remaining(n,bundles)
        return <div className="line" key={n.id}>
          <div><b>{n.area} shelter · {n.item}</b><p>Request #{n.id} · {n.qty} requested {n.urgent && '· Urgent'}</p></div>
          <strong>{left<0 ? -left+' excess · Admin review' : left+' still needed'}</strong>
        </div>
      }) : rows.map(b=>{
        const options=matches(b,data)
        const destination=needs.find(n=>n.id===b.need)
        const next=states[states.indexOf(b.status)+1]
        function update(status:typeof b.status,need?:number) {
          save({...data,bundles:bundles.map(row=>row===b?{...row,status,need}:row)})
        }
        return <div className="line" key={b.id}>
          <div><b>#{b.id} · {b.qty} {b.item}</b><p>{b.area} collection point {destination && ' → '+destination.area+' shelter'}</p></div>
          <span className="rounded-full bg-blue-400/15 px-3 py-1 text-sm">{b.status}</span>
          {pickup && volunteer && <form className="flex flex-wrap gap-2" onSubmit={e=>{
            e.preventDefault()
            const target=options.find(n=>n.id===Number(new FormData(e.currentTarget).get('need')))
            if(target) update('Reserved',target.id)
          }}>
            <select name="need" aria-label={'Destination for '+b.id}>{options.map(n=><option value={n.id} key={n.id}>{n.area} · {remaining(n,bundles)} needed {n.urgent?'· Urgent':''}</option>)}</select>
            <button className="action">Claim bundle</button>
          </form>}
          {pickup && !volunteer && <span>Best match · {options[0].area}</span>}
          {!inventory && destination && <>
            {admin && b.status==='Reserved' && <button className="action" onClick={()=>update('Available')}>Release reservation</button>}
            {volunteer && next && <button className="action" onClick={()=>update(next,b.need)}>{next==='Delivered'?'Confirm delivery':'Confirm pickup'}</button>}
          </>}
        </div>
      })}
      {!(requests?shown:rows).length && <p className="py-8 text-center">No matching records.</p>}
    </div>
  </>
}
