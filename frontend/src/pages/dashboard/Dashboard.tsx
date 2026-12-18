import WaterDrop from '@/components/dashboard/WaterDrop'
import FrostGlass from '@/components/ui/fancy-frost-glass'
import {useEffect,useState} from 'react'
import {LayoutGrid,Package,HouseHeart,Waypoints,Truck,MapPin,ChartColumn,Settings,LogOut,Snowflake} from 'lucide-react'
import { motion } from 'motion/react'
import { routes, path as initialPath } from '@/routes'
import { user, areas, readData, total, remaining, type Data } from '@/lib/demo'
import Overview from '@/components/dashboard/Overview'
import Weather from '@/components/dashboard/Weather'
import Operations from './Operations'

export const pages=[
  {href:routes.dashboard,label:'Overview',Icon:LayoutGrid},
  {href:routes.inventory,label:'Inventory',Icon:Package},
  {href:routes.needs,label:'Shelter needs',Icon:HouseHeart},
  {href:routes.matches,label:'Matches',Icon:Waypoints},
  {href:routes.deliveries,label:'Deliveries',Icon:Truck},
  {href:routes.areas,label:'Areas',Icon:MapPin},
  {href:routes.reports,label:'Reports',Icon:ChartColumn},
  {href:routes.settings,label:'Settings',Icon:Settings},
]

export default function Dashboard(){
  const [path,setPath]=useState(initialPath)
  useEffect(()=>{
    const back=()=>setPath(location.pathname.replace(/\/+$/, ""))
    window.addEventListener("popstate",back)
    return ()=>window.removeEventListener("popstate",back)
  },[])
  function navigate(event: React.MouseEvent){
    if(event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    const link=(event.target as Element).closest("a")
    if(!link || link.origin!==location.origin || !pages.some(p=>p.href===link.pathname)) return
    event.preventDefault()
    if(path===link.pathname) return
    history.pushState(null,"",link.pathname)
    setPath(link.pathname)
    window.scrollTo(0,0)
  }
  useEffect(()=>setMessage(""),[path])
  const [data,setData]=useState(readData)
  const [message,setMessage]=useState('')
  useEffect(()=>{
    const refresh=()=>setData(readData())
    window.addEventListener('storage',refresh)
    return ()=>window.removeEventListener('storage',refresh)
  },[])
  function save(next:Data){
    if(JSON.stringify(readData())!==JSON.stringify(data)){
      setData(readData())
      setMessage('Inventory changed. Review the latest quantities and retry.')
      return
    }
    localStorage.setItem('cf.demo.v1',JSON.stringify(next))
    setData(next)
    setMessage('Saved in this browser.')
  }
  const title=pages.find(p=>p.href===path)!.label
  return <div onClick={navigate} className="workspace mx-auto min-h-svh max-w-[1460px] px-4 pb-24 pt-6 sm:px-8">
    <title>{title+' | COLDFRONT'}</title>
    <header className="flex flex-wrap items-center justify-between gap-4">
      <a href={routes.home} className="flex items-center gap-2 text-xl font-semibold"><Snowflake/> COLDFRONT</a>
      <Weather area="Kolkata"/>
      <a href={routes.settings} className="text-sm">{user?.name} · {user?.role}</a>
      <button className="action" onClick={()=>{sessionStorage.removeItem('cf.role');location.replace(routes.login)}}><LogOut size={16}/>Sign out</button>
    </header>
    <div className="mt-8 grid gap-6 lg:grid-cols-[210px_1fr]">
      <nav aria-label="Dashboard" className="relative flex flex-wrap gap-1 self-start rounded-3xl bg-[#17375e] p-3 text-white lg:sticky lg:top-6 lg:flex-col">
        <WaterDrop path={path}/>
        {pages.map(({href,label,Icon})=><a key={href} href={href} aria-current={path===href?'page':undefined}
          className="relative flex items-center gap-2 rounded-2xl px-3 py-3 text-sm hover:text-sky-100"><Icon size={17}/>{label}</a>)}
      </nav>
      <motion.main key={path} initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} className="grid min-w-0 content-start gap-5">
        <div><p className="text-xs font-semibold uppercase tracking-widest">Kolkata · Demo workspace</p>
          <h1 className="mt-1 font-hero text-4xl">{title}</h1></div>
        {message && <p role="status">{message}</p>}
        {path===routes.dashboard || path===routes.reports ? <Overview path={path} data={data}/> :
          path===routes.areas ? <div className="grid gap-4 md:grid-cols-2">{areas.map(area=>
            <div className="panel" key={area}>
              <FrostGlass /><h2>{area}</h2><Weather area={area}/>
              <p className="mt-4">Collection point · {total(data.bundles.filter(b=>b.area===area && b.status==='Available'))} available items</p>
              {data.needs.filter(n=>n.area===area).map(n=><p key={n.id}>{n.item} · {Math.max(0,remaining(n,data.bundles))} still needed</p>)}
            </div>)}</div> :
          path===routes.settings ? <div className="panel grid gap-4">
            <FrostGlass /><h2>{user?.role}</h2><p>{user?.id}@coldfront.test</p>
            <p>{user?.id==='collection'||user?.id==='shelter'?'Assigned area · Salt Lake':'All Kolkata areas'}</p>
            <form onSubmit={e=>{e.preventDefault();localStorage.setItem('cf.name.'+user?.id,String(new FormData(e.currentTarget).get('name')).trim());location.reload()}}>
              <label>Display name<input required pattern=".*\S.*" name="name" maxLength={40} defaultValue={user?.name}/></label>
              <button className="action mt-3">Save profile</button>
            </form>
            <a href={routes.help}>Help center →</a><a href={routes.privacy}>Privacy policy →</a>
          </div> : <Operations path={path} data={data} save={save}/>}
        <div className="text-xs">Sample operations · Weather by <a className="underline" href="https://open-meteo.com/">Open-Meteo</a></div>
      </motion.main>
    </div>
  </div>
}


