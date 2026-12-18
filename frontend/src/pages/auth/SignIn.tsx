import FrostGlass from '@/components/ui/fancy-frost-glass'
import { login } from '@/lib/demo'
import { routes } from '@/routes'
import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, Eye, EyeOff, LockKeyhole, Mail, Snowflake } from 'lucide-react'
import SignInAnimation from '@/components/ui/pro-sign-in-animation'
import { FlowButton } from '@/components/ui/flow-button'

export default function SignIn() {
  const [visible, setVisible] = useState(false)
  const [notice, setNotice] = useState(false)
  const reduce = useReducedMotion()
  const Toggle = visible ? EyeOff : Eye
  const field = 'flex items-center gap-3 rounded-xl border border-blue-200 bg-white/70 pl-4 text-slate-600 focus-within:ring-2 focus-within:ring-ring'
  return <main className="relative grid min-h-svh place-items-center overflow-hidden bg-radial from-white via-sky-100 to-[#aec3e9] px-4 py-24">
    <title>Sign in | COLDFRONT</title>
    <SignInAnimation />
    <a href={routes.home} className="absolute top-7 left-[5vw] flex items-center gap-2 font-semibold hover:underline">
      <ArrowLeft size={18} /> Back to home
    </a>
    <motion.section initial={reduce ? false : {opacity:0,y:16}} animate={{opacity:1,y:0}} transition={{duration:.55}}
      className="relative w-full max-w-md rounded-[2rem] border border-white bg-white/55 p-6 shadow-xl shadow-blue-900/10 backdrop-blur-xl sm:p-10">
      <FrostGlass coverage={.29} />
      <div className="flex items-center justify-center gap-2 font-semibold tracking-wider">
        <Snowflake className="text-blue-700" /> COLDFRONT
      </div>
      <h1 className="mt-6 text-center font-hero text-4xl">Welcome back</h1>
      <p className="mt-2 text-center text-slate-600">Demo workspace · Use only your test credentials.</p>
      <form className="mt-7 grid gap-3" onSubmit={event => { event.preventDefault(); setNotice(!login(new FormData(event.currentTarget))) }}>
        <label htmlFor="email" className="font-semibold">Email address</label>
        <div className={field}>
          <Mail aria-hidden size={19} />
          <input required name="email" id="email" type="email" autoComplete="username" placeholder="you@example.com"
            className="h-12 min-w-0 flex-1 text-foreground outline-none" />
        </div>
        <label htmlFor="password" className="mt-2 font-semibold">Password</label>
        <div className={field}>
          <LockKeyhole aria-hidden size={19} />
          <input required name="password" id="password" type={visible ? 'text' : 'password'} autoComplete="current-password"
            className="h-12 min-w-0 flex-1 text-foreground outline-none" />
          <button type="button" aria-label={visible ? 'Hide password' : 'Show password'}
            className="p-3" onClick={() => setVisible(!visible)}><Toggle size={19} /></button>
        </div>
        <FlowButton type="submit" text="Sign in" className="mt-4 h-12 text-base" />
        {notice && <p role="status" className="text-center text-sm">Check your demo email and password.</p>}
      </form>
      <a href={routes.privacy} className="mt-4 block text-center text-sm underline">Privacy policy</a>
    </motion.section>
  </main>
}


