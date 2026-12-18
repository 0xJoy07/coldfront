import FrostGlass from '@/components/ui/fancy-frost-glass'
import { anchors, routes, path } from '@/routes'
import {user} from '@/lib/demo'

const info = {
  [routes.privacy]: ['Privacy policy',
    'This preview checks the published demo credentials in your browser. Enter only sample information. The app does not transmit or save the password you type.',
    'The current role lives in session storage until sign-out or the end of the tab session. Theme, profile names, sample stock and delivery changes remain in local storage across visits and are shared by demo accounts in this browser. Clear this site’s data to reset them.',
    'Weather requests send fixed Kolkata coordinates to Open-Meteo. Your browser also shares your IP address with the provider. The preview never requests your device location. Hosting providers may log page requests.'],
  [routes.terms]: ['Terms of use',
    'Use this preview to try donation workflows with fictional data. Do not enter personal details or rely on these records for real pickups or emergency assistance.',
    'A claim here changes local sample inventory only. It does not contact a shelter, reserve real supplies or dispatch a volunteer. CSV exports stay on your device.'],
  [routes.help]: ['Help center',
    'Collection managers register whole bundles at Salt Lake in Inventory. Shelter managers update the total required for each item in Shelter needs.',
    'Volunteers choose a destination under Matches, claim the bundle and confirm pickup and handoff in Deliveries. Admins can release reservations before pickup.',
    'Use the same browser to switch demo roles. The moon or sun button changes the theme across pages.'],
}
export default function Information(){
  const [title,...paragraphs]=info[path as keyof typeof info] ?? ['Page not found','Check the address or return home.']
  return <main className="mx-auto min-h-svh max-w-3xl px-5 py-20">
    <title>{title+' | COLDFRONT'}</title>
    <a href={routes.home}>← COLDFRONT</a>
    <div className="panel my-8 grid gap-6 text-lg leading-relaxed">
      <FrostGlass coverage={.12} /><h1 className="font-hero text-4xl">{title}</h1>
      {paragraphs.map(p=><p key={p}>{p}</p>)}
    </div>
    <nav className="flex flex-wrap gap-5 underline">
      <a href={user?routes.dashboard:routes.login}>{user?'Dashboard':'Sign in'}</a>
      <a href={routes.home+anchors.faq}>FAQ</a><a href={routes.privacy}>Privacy policy</a><a href={routes.terms}>Terms</a>
    </nav>
  </main>
}

