import FrostGlass from '@/components/ui/fancy-frost-glass'
import { anchors, routes, path } from '@/routes'
import { hasSession } from '@/lib/auth'

const info = {
  [routes.privacy]: ['Privacy policy',
    'Blanket Run uses Amazon Cognito for account registration, email verification and sign-in. Verified account identity is used by the backend to access your profile and role in DynamoDB.',
    'The current browser application keeps short-lived Cognito tokens in session storage for the duration of the tab session. Sign out revokes the Cognito session and clears locally stored tokens. Do not share your credentials.',
    'The current dashboard inventory, shelter-needs and matching workspace still uses sample data stored in this browser. Those demo operations do not reserve or dispatch real supplies. Weather requests use Open-Meteo; hosting and authentication providers may process standard connection metadata.'],
  [routes.terms]: ['Terms of use',
    'Use Blanket Run only with accurate account and organization information. Shelter and collection-point registrations require administrator review before their records become operational.',
    'Until inventory, matching, claims and delivery APIs are connected, dashboard operational changes are sample data only. Do not rely on them to arrange real pickups, deliveries or emergency assistance.'],
  [routes.help]: ['Help center',
    'Create an account with a verified email address, then choose Volunteer, Shelter or Collection Point during onboarding. Volunteers can access the current demo workspace after onboarding. Organization accounts wait for administrator approval.',
    'Shelter and collection-point applicants should enter their actual service region, address and map coordinates. An administrator reviews pending applications before activation.',
    'Inventory, shelter needs, matches and deliveries are currently preview workflows using sample browser data. They will be connected to the live API in subsequent implementation steps.'],
}
export default function Information(){
  const [title,...paragraphs]=info[path as keyof typeof info] ?? ['Page not found','Check the address or return home.']
  return <main className="mx-auto min-h-svh max-w-3xl px-5 py-20">
    <title>{title+' | COLDFRONT'}</title>
    <a href={routes.home}>← COLDFRONT</a>
    <div className="panel my-8 grid gap-6 text-lg leading-relaxed">
      <FrostGlass coverage={.12}/><h1 className="font-hero text-4xl">{title}</h1>
      {paragraphs.map(p=><p key={p}>{p}</p>)}
    </div>
    <nav className="flex flex-wrap gap-5 underline">
      <a href={hasSession()?routes.dashboard:routes.login}>{hasSession()?'Dashboard':'Sign in'}</a>
      <a href={routes.home+anchors.faq}>FAQ</a><a href={routes.privacy}>Privacy policy</a><a href={routes.terms}>Terms</a>
    </nav>
  </main>
}
