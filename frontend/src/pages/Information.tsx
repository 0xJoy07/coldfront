import FrostGlass from '@/components/ui/fancy-frost-glass'
import { anchors, routes, path } from '@/routes'
import { hasSession } from '@/lib/auth'

const info = {
  [routes.privacy]: ['Privacy policy',
    'Blanket Run uses Amazon Cognito for account registration, email verification and sign-in. Verified account identity is used by the backend to access your profile and role in DynamoDB.',
    'The current browser application keeps short-lived Cognito tokens in session storage for the duration of the tab session. Sign out clears local tokens and requests global sign-out from Cognito. Do not share your credentials.',
    'Dashboard actions use the configured API unless the workspace is marked Demo. Demo operations stay in this browser. Weather requests use Open-Meteo; hosting and authentication providers may process standard connection metadata.'],
  [routes.terms]: ['Terms of use',
    'Use Blanket Run only with accurate account and organization information. Shelter and collection-point registrations require administrator review before their records become operational.',
    'Check the location and quantity before reserving supplies. Confirm pickup and delivery only after the physical handoff.'],
  [routes.help]: ['Help center',
    'Create an account with a verified email address, then choose Volunteer, Shelter or Collection Point during onboarding. All three account types require administrator approval before accessing operational features.',
    'All applicants remain pending until an administrator reviews the application. Shelter and collection-point applicants should also enter their actual service region, address and map coordinates.',
    'Volunteers can reserve matches and track pickup deadlines in Deliveries. Managers can publish inventory or needs at approved locations. Administrators review applications after signing in.'],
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
