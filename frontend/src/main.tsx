import SignIn from '@/pages/auth/SignIn'
import SignUp from '@/pages/auth/SignUp'
import Snow from '@/components/landingPage/Snow'
import { createRoot } from 'react-dom/client'
import Hero from '@/pages/landingPage/Hero'
import Blankets from '@/pages/landingPage/Blankets'
import DonationInfo from '@/pages/landingPage/DonationInfo'
import Footer from '@/components/landingPage/Footer'
import './index.css'
import { MotionConfig } from 'motion/react'
import { routes, path } from './routes'
import { hasSession } from './lib/auth'
import Dashboard, {pages} from './pages/dashboard/Dashboard'
import Information from './pages/Information'
import './theme.css'

// Smooth-scroll all same-page anchor links instead of instant jumping
document.addEventListener('click', (e) => {
  const link = (e.target as Element).closest('a')
  if (!link) return
  const href = link.getAttribute('href')
  if (!href || !href.startsWith('#')) return
  const target = href === '#' ? document.body : document.getElementById(href.slice(1))
  if (!target) return
  e.preventDefault()
  target.scrollIntoView({ behavior: 'smooth', block: 'start' })
})

function Page(){
  if (path === routes.home) return <>
    <main id="top"><Hero /><Blankets /><DonationInfo /></main><Footer />
  </>
  if (path === routes.login) return <SignIn />
  if (path === routes.register) return <SignUp />
  if (pages.some(p=>p.href===path)) {
    if (!hasSession()) { location.replace(routes.login); return null }
    return <Dashboard />
  }
  return <Information />
}

createRoot(document.getElementById('root')!).render(
  <MotionConfig reducedMotion="user"><Page /><Snow /></MotionConfig>
)
