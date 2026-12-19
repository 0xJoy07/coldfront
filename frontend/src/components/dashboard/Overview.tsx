import FrostGlass from '@/components/ui/fancy-frost-glass'
import { useState } from 'react'
import { motion } from 'motion/react'
import { Download, ArrowUpRight, PackageOpen, HouseHeart, Truck, CircleCheck } from 'lucide-react'
import { areas, items, remaining, total, type Data } from '@/lib/demo'
import { routes } from '@/routes'
import type { UserRole } from '@/lib/auth'

export default function Overview({data,path,role}:{data:Data,path:string,role:UserRole}) {
  const [category,setCategory]=useState('All items')
  const [area,setArea]=useState(areas[0])
  const filter=(row:{item:string})=>category==='All items'||row.item===category
  const stock=data.bundles.filter(filter)
  const needs=data.needs.filter(filter)
  const demand=total(needs)
  const delivered=stock.filter(b=>b.status==='Delivered')
  const outstanding=needs.reduce((sum,n)=>sum+Math.max(0,remaining(n,stock)),0)
  const share=demand ? Math.round(total(delivered)*100/demand) : 0
  const metrics=[
    ['Available',total(stock.filter(b=>b.status==='Available')),routes.inventory,PackageOpen],
    ['Still needed',outstanding,routes.needs,HouseHeart],
    ['In transit',total(stock.filter(b=>b.status==='In transit')),routes.deliveries,Truck],
    ['Delivered',total(delivered),routes.reports,CircleCheck],
  ] as const
  const bars=areas.map(place=>{
    const requests=needs.filter(n=>n.area===place)
    return {place, requested:total(requests), received:total(delivered.filter(b=>requests.some(n=>n.id===b.need)))}
  })
  const csv=['Bundle,Pickup,Item,Quantity,Status,Shelter',...stock.map(b=>[b.id,b.area,b.item,b.qty,b.status,needs.find(n=>n.id===b.need)?.area].join(','))].join('\n')
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex rounded-full bg-blue-400/10 p-1">
        {['All items',...items].map(item=><button key={item} aria-pressed={category===item} onClick={()=>setCategory(item)}
          className="rounded-full px-3 py-2 text-sm aria-pressed:bg-[#35576a] aria-pressed:text-white">{item}</button>)}
      </div>
      <a download="coldfront.csv" href={'data:text/csv;charset=utf-8,'+encodeURIComponent(csv)} className="action"><Download size={16}/>Export CSV</a>
    </div>
    {path===routes.reports ? <div className="panel">
      <h2>Allocation by shelter</h2>
      <p className="mt-1 text-sm">Reserved and in-transit items count toward the request. Negative balances need review.</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-right text-sm tabular-nums">
          <thead><tr>{['Shelter','Item','Requested','Reserved','In transit','Delivered','Balance'].map(h=>
            <th key={h} className="whitespace-nowrap p-3 first:text-left">{h}</th>)}</tr></thead>
          <tbody>{needs.map(n=>{
            const assigned=stock.filter(b=>b.need===n.id)
            return <tr key={n.id} className="border-t border-blue-300/25">
              <th scope="row" className="whitespace-nowrap p-3 text-left">{n.area}</th>
              <td className="p-3">{n.item}</td><td className="p-3">{n.qty}</td>
              {['Reserved','In transit','Delivered'].map(s=><td className="p-3" key={s}>{total(assigned.filter(b=>b.status===s))}</td>)}
              <td className="p-3 font-semibold">{remaining(n,stock)}</td>
            </tr>
          })}</tbody>
        </table>
      </div>
    </div> : <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {metrics.map(([label,value,href,Icon],i)=><motion.a key={label} href={href} 
        initial={{y:12,opacity:0}} animate={{y:0,opacity:1}} transition={{delay:i*.06}} whileHover={{y:-3}}
        className="panel metric">
        <FrostGlass coverage={.26} />
        <span className="flex items-center gap-2 text-sm font-semibold"><Icon size={17}/>{label}<ArrowUpRight className="ml-auto opacity-45" size={16}/></span>
        <strong className="mt-5 mr-2 inline-block font-hero text-4xl">{value}</strong><small>{category==='All items'?'items':category.toLowerCase()}</small>
      </motion.a>)}
    </div>}
    <div className="grid gap-4 md:grid-cols-[2fr_3fr]">
      <div className="nightfall rounded-2xl p-6 text-white">
        <FrostGlass />
        <h2>Delivery progress</h2>
        <div className="relative mx-auto max-w-64">
          <svg viewBox="0 0 220 130" fill="none" strokeWidth="16" strokeLinecap="round" aria-hidden>
            <path d="M20 112a90 90 0 0 1 180 0" stroke="#ffffff25"/>
            <motion.path d="M20 112a90 90 0 0 1 180 0" stroke="#f2c59d" initial={{pathLength:0,pathSpacing:2}} animate={{pathLength:Math.min(1,share/100)}} transition={{duration:.85}}/>
          </svg>
          <b className="absolute inset-x-0 bottom-3 text-center text-4xl">{share}%</b>
        </div>
        <p className="mt-4 text-center text-sm">{total(delivered)} of {demand} requested items delivered</p>
      </div>
      <div className="panel">
        <h2>Shelter coverage</h2>
        <p className="mt-1 text-sm" aria-live="polite">{area} · {bars.find(b=>b.place===area)?.received} delivered of {bars.find(b=>b.place===area)?.requested} requested</p>
        <div className="mt-5 flex h-44 gap-2">
          {bars.map(b=><button key={b.place} onFocus={()=>setArea(b.place)} onPointerEnter={()=>setArea(b.place)} onClick={()=>setArea(b.place)}
            aria-label={b.place+' '+b.received+' of '+b.requested} className="flex flex-1 flex-col items-center justify-end gap-2 text-xs">
            <span className="relative w-8 overflow-hidden rounded-xl bg-[var(--track)]" style={{height:130*b.requested/Math.max(1,...bars.map(r=>r.requested))}}>
              <motion.span className="absolute inset-x-0 bottom-0 rounded-xl bg-[var(--bar)]" initial={{height:0}} animate={{height:100*b.received/Math.max(b.requested,1)+'%'}}/>
            </span>{b.place}
          </button>)}
        </div>
      </div>
    </div>
    <div className="panel">
      <h2>Urgent requests</h2>
      {needs.filter(n=>n.urgent && remaining(n,stock)>0).map(n=><a key={n.id} className="line" href={routes.needs}>
        {n.area} shelter <b>{remaining(n,stock)} {n.item.toLowerCase()} needed</b>
      </a>)}
      {!needs.some(n=>n.urgent && remaining(n,stock)>0) && <p>All urgent requests are covered.</p>}
      <a className="action mt-4" href={role==='VOLUNTEER'?routes.matches:role==='SHELTER_MANAGER'?routes.needs:role==='COLLECTION_MANAGER'?routes.inventory:role==='ADMIN'?routes.reports:routes.dashboard}>Open {role.toLowerCase().replaceAll('_',' ')} tools <ArrowUpRight size={16}/></a>
    </div>
  </>
}




