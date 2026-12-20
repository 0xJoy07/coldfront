import WaterDrop from '@/components/dashboard/WaterDrop'
import FrostGlass from '@/components/ui/fancy-frost-glass'
import {useEffect,useState,type FormEvent} from 'react'
import {LayoutGrid,Package,HouseHeart,Waypoints,Truck,MapPin,ChartColumn,Settings,LogOut,Snowflake} from 'lucide-react'
import { motion } from 'motion/react'
import { routes, path as initialPath } from '@/routes'
import { areas, readData, total, remaining, type Data } from '@/lib/demo'
import { getMe, logout, updateMyProfile, type UserProfile } from '@/lib/auth'
import Overview from '@/components/dashboard/Overview'
import Weather from '@/components/dashboard/Weather'
import Operations from './Operations'

import LiveOperations, { rolePages } from './LiveOperations'

const demo = import.meta.env.VITE_DEMO_MODE === 'true'
export const pages=[
  {href:routes.dashboard,label:'Overview',Icon:LayoutGrid},
  {href:routes.inventory,label:'Inventory',Icon:Package},
  {href:routes.needs,label:'Shelter needs',Icon:HouseHeart},
  {href:routes.matches,label:'Matches',Icon:Waypoints},
  {href:routes.deliveries,label:'Deliveries',Icon:Truck},
  {href:routes.areas,label:'Areas',Icon:MapPin},
  {href:routes.reports,label:'Reports',Icon:ChartColumn},
  {href:routes.reviews,label:'Applications',Icon:HouseHeart},
  {href:routes.settings,label:'Settings',Icon:Settings},
]

export default function Dashboard(){
  const [path,setPath]=useState(initialPath)
  const [profile,setProfile]=useState<UserProfile|null>(null)
  const [profileLoading,setProfileLoading]=useState(true)
  const [profileError,setProfileError]=useState('')
  const [signingOut,setSigningOut]=useState(false)
  useEffect(()=>{
    getMe().then(result=>{
      if(!result.profile){location.replace(`${routes.register}?complete=1`);return}
      setProfile(result.profile)
    }).catch(cause=>{
      setProfileError(cause instanceof Error?cause.message:'Could not load your profile.')
      if(cause instanceof Error && ("status" in cause) && (cause as Error & {status?:number}).status===401){
        void logout().finally(()=>location.replace(routes.login))
      }
    }).finally(()=>setProfileLoading(false))
  },[])
  useEffect(()=>{
    const back=()=>setPath(location.pathname.replace(/\/+$/, ""))
    window.addEventListener("popstate",back)
    return ()=>window.removeEventListener("popstate",back)
  },[])
  function navigate(event:React.MouseEvent){
    if(event.defaultPrevented||event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return
    const link=(event.target as Element).closest("a")
    if(!link||link.origin!==location.origin||!pages.some(p=>p.href===link.pathname))return
    event.preventDefault()
    if(path===link.pathname)return
    history.pushState(null,"",link.pathname);setPath(link.pathname);window.scrollTo(0,0)
  }
  const [data,setData]=useState<Data>(()=>demo ? readData() : {bundles:[], needs:[]})
  const [message,setMessage]=useState('')
  useEffect(()=>setMessage(''),[path])
  useEffect(()=>{
    if (!demo) return
    const refresh=()=>setData(readData())
    window.addEventListener('storage',refresh)
    return ()=>window.removeEventListener('storage',refresh)
  },[])
  function save(next:Data){
    if(JSON.stringify(readData())!==JSON.stringify(data)){
      setData(readData());setMessage('Demo data changed in another tab. Review the latest quantities and retry.');return
    }
    localStorage.setItem('cf.demo.v1',JSON.stringify(next));setData(next);setMessage('Saved in this browser (demo only).')
  }
  async function handleSignOut(){
    setSigningOut(true)
    try{await logout()}finally{location.replace(routes.login)}
  }
  async function saveProfile(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setMessage('')
    const form=new FormData(event.currentTarget)
    try{
      const updated=await updateMyProfile({displayName:String(form.get('displayName')).trim(),phone:String(form.get('phone')).trim()})
      setProfile(updated);setMessage('Profile updated.')
    }catch(cause){setMessage(cause instanceof Error?cause.message:'Could not update profile.')}
  }
  if(profileLoading)return <main className="grid min-h-svh place-items-center"><p>Loading your account...</p></main>
  if(profileError&&!profile)return <main className="grid min-h-svh place-items-center p-6"><div className="panel max-w-md"><h1 className="text-2xl font-semibold">Unable to load account</h1><p className="mt-2">{profileError}</p><a className="mt-4 inline-block underline" href={routes.login}>Return to sign in</a></div></main>
  if(!profile)return null
  if(profile.accountStatus==='PENDING_REVIEW')return <main className="grid min-h-svh place-items-center p-6">
    <div className="panel max-w-lg text-center"><Snowflake className="mx-auto mb-4 text-blue-700" size={32}/><h1 className="font-hero text-4xl">Application under review</h1>
      <p className="mt-3 text-slate-700">Your {profile.role==='VOLUNTEER'?'volunteer':profile.role==='SHELTER_MANAGER'?'shelter':'collection point'} application is waiting for administrator approval. You can sign out and return later.</p>
      <button className="action mt-6" disabled={signingOut} onClick={handleSignOut}><LogOut size={16}/>Sign out</button>
    </div>
  </main>
  if(profile.accountStatus!=='ACTIVE')return <main className="grid min-h-svh place-items-center p-6"><div className="panel max-w-lg text-center"><h1 className="font-hero text-3xl">Account unavailable</h1><p className="mt-3">This account is not currently active. Contact the Blanket Run administrator.</p><button className="action mt-5" onClick={handleSignOut}>Sign out</button></div></main>
  const allowed = rolePages[profile.role]
  const visible = pages.filter(p => demo ? p.href !== routes.reviews :
    p.href === routes.dashboard || p.href === routes.settings || allowed.includes(p.href))
  const active = visible.find(p => p.href === path) ?? visible[0]
  const title = active.label
  return <div onClick={navigate} className="workspace mx-auto min-h-svh max-w-[1460px] px-4 pb-24 pt-6 sm:px-8">
    <title>{title+' | COLDFRONT'}</title>
    <header className="flex flex-wrap items-center justify-between gap-4">
      <a href={routes.home} className="flex items-center gap-2 text-xl font-semibold"><Snowflake/> COLDFRONT</a>
      <Weather area="Kolkata"/>
      <a href={routes.settings} className="text-sm">{profile.displayName} · {profile.role.replaceAll('_',' ')}</a>
      <button className="action" disabled={signingOut} onClick={handleSignOut}><LogOut size={16}/>Sign out</button>
    </header>
    <div className="mt-8 grid gap-6 lg:grid-cols-[210px_1fr]">
      <nav aria-label="Dashboard" className="relative flex flex-wrap gap-1 self-start rounded-3xl bg-[#17375e] p-3 text-white lg:sticky lg:top-6 lg:flex-col">
        <WaterDrop path={active.href}/>
        {visible.map(({href,label,Icon})=><a key={href} href={href} aria-current={active.href===href?'page':undefined}
          className="relative flex items-center gap-2 rounded-2xl px-3 py-3 text-sm hover:text-sky-100"><Icon size={17}/>{label}</a>)}
      </nav>
      <motion.main key={path} initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} className="grid min-w-0 content-start gap-5">
        <div><p className="text-xs font-semibold uppercase tracking-widest">{demo ? 'Demo workspace' : profile.serviceRegionId || 'Operations'}</p><h1 className="mt-1 font-hero text-4xl">{title}</h1></div>
        {message&&<p role="status">{message}</p>}
        {!demo && path !== routes.settings ? <LiveOperations role={profile.role} path={active.href}/> :
          path===routes.dashboard||path===routes.reports?<Overview path={path} data={data} role={profile.role}/>:
          path===routes.areas?<div className="grid gap-4 md:grid-cols-2">{areas.map(area=><div className="panel" key={area}>
            <FrostGlass/><h2>{area}</h2><Weather area={area}/>
            <p className="mt-4">Collection point · {total(data.bundles.filter(b=>b.area===area&&b.status==='Available'))} available items</p>
            {data.needs.filter(n=>n.area===area).map(n=><p key={n.id}>{n.item} · {Math.max(0,remaining(n,data.bundles))} still needed</p>)}
          </div>)}</div>:
          path===routes.settings?<div className="panel grid gap-4">
            <FrostGlass/><h2>{profile.role.replaceAll('_',' ')}</h2><p>{profile.email}</p><p>Account status · {profile.accountStatus}</p>
            <form onSubmit={saveProfile} className="grid max-w-md gap-3">
              <label>Display name<input required pattern=".*\S.*" name="displayName" maxLength={80} defaultValue={profile.displayName}/></label>
              <label>Phone (international format)<input name="phone" placeholder="+919876543210" defaultValue={profile.phone??''}/></label>
              <button className="action mt-2">Save profile</button>
            </form>
            <a href={routes.help}>Help center →</a><a href={routes.privacy}>Privacy policy →</a>
          </div>:<Operations path={path} data={data} save={save} role={profile.role}/>}
        <div className="text-xs">{demo && 'Sample operations are stored in this browser.'} Weather by <a className="underline" href="https://open-meteo.com/">Open-Meteo</a></div>
      </motion.main>
    </div>
  </div>
}
