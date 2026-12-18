import SignIn from '@/pages/auth/SignIn'
import Snow from '@/components/landingPage/Snow'
import { createRoot } from 'react-dom/client'
import Hero from '@/pages/landingPage/Hero'
import Blankets from '@/pages/landingPage/Blankets'
import DonationInfo from '@/pages/landingPage/DonationInfo'
import Footer from '@/components/landingPage/Footer'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <>
    {location.pathname === '/sign-in' ? <SignIn /> : <>
    <main id="top">
      <Hero />
      <Blankets />
      <DonationInfo />
    </main>
    <Footer />
    </>}
    <Snow />
  </>
)


