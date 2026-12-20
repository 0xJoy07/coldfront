import FrostGlass from '@/components/ui/fancy-frost-glass'
import { login, getMe, forgotPassword, resetPassword, type Challenge } from '@/lib/auth'
import { routes } from '@/routes'
import { useState, type FormEvent } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, Eye, EyeOff, LockKeyhole, Mail, Snowflake } from 'lucide-react'
import SignInAnimation from '@/components/ui/pro-sign-in-animation'
import { FlowButton } from '@/components/ui/flow-button'

export default function SignIn() {
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [step, setStep] = useState<'login' | 'forgot' | 'reset' | 'mfa'>('login')
  const [challenge, setChallenge] = useState<Challenge>()
  const [notice, setNotice] = useState('')
  const title = { login: 'Welcome back', forgot: 'Forgot password?', reset: 'Reset password', mfa: 'Verify sign-in' }[step]
  const reduce = useReducedMotion()
  const Toggle = visible ? EyeOff : Eye
  const field = 'flex items-center gap-3 rounded-xl border border-blue-200 bg-white/70 pl-4 text-slate-600 focus-within:ring-2 focus-within:ring-ring'
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return
    setNotice('')
    setError('')
    setLoading(true)
    const form = new FormData(event.currentTarget)
    try {
      const email = String(form.get('email'))
      const password = String(form.get('password'))
      const code = String(form.get('code'))
      if (step === 'forgot') {
        await forgotPassword(email)
        setNotice('If your account is eligible, check your email for a code.')
        return setStep('reset')
      }
      if (step === 'reset') {
        await resetPassword(email, code, password)
        setNotice('Password updated. Sign in with your new password.')
        return setStep('login')
      }
      const next = step === 'mfa' ? await login(email, code, challenge) : await login(email, password)
      if (next) {
        setChallenge(next)
        return setStep('mfa')
      }
      const result = await getMe()
      location.replace(result.profile ? routes.dashboard : `${routes.register}?complete=1`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to sign in. Try again.')
    } finally {
      setLoading(false)
    }
  }
  return <main className="relative grid min-h-svh place-items-center overflow-hidden bg-radial from-white via-sky-100 to-[#aec3e9] px-4 py-24">
    <title>Sign in | COLDFRONT</title>
    <SignInAnimation />
    <a href={routes.home} className="absolute top-7 left-[5vw] flex items-center gap-2 font-semibold hover:underline">
      <ArrowLeft size={18} /> Back to home
    </a>
    <motion.section initial={reduce ? false : {opacity:0,y:16}} animate={{opacity:1,y:0}} transition={{duration:.55}}
      className="relative w-full max-w-md rounded-[2rem] border border-white bg-white/55 p-6 shadow-xl shadow-blue-900/10 backdrop-blur-xl sm:p-10">
      <FrostGlass coverage={.29} />
      <div className="flex items-center justify-center gap-2 font-semibold tracking-wider"><Snowflake className="text-blue-700" /> COLDFRONT</div>
      <h1 className="mt-6 text-center font-hero text-4xl">{title}</h1>
      <p className="mt-2 text-center text-slate-600">{notice || (step === 'mfa' ? 'Enter the code from your authenticator app.' : step === 'login' ? 'Sign in to your Blanket Run account.' : 'Use your registered email address.')}</p>
      <form className="mt-7 grid gap-3" onSubmit={handleSubmit}>
        <label htmlFor="email" className="font-semibold">Email address</label>
        <div className={field}><Mail aria-hidden size={19} />
          <input required name="email" readOnly={step === 'reset' || step === 'mfa'} id="email" type="email" autoComplete="username" placeholder="you@example.com"
            className="h-12 min-w-0 flex-1 text-foreground outline-none" />
        </div>
        {(step === 'reset' || step === 'mfa') && <label className="grid gap-2 font-semibold">Verification code
          <input required name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" className={field + ' h-12'} />
        </label>}
        {(step === 'login' || step === 'reset') && <div key={step} className="grid gap-2">
        <label htmlFor="password" className="mt-2 font-semibold">{step === 'reset' ? 'New password' : 'Password'}</label>
        <div className={field}><LockKeyhole aria-hidden size={19} />
          <input required name="password" id="password" type={visible ? 'text' : 'password'} autoComplete={step === 'reset' ? 'new-password' : 'current-password'}
            className="h-12 min-w-0 flex-1 text-foreground outline-none" />
          <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} className="p-3" onClick={() => setVisible(!visible)}><Toggle size={19} /></button>
        </div>
        </div>}
        <button type="button" disabled={loading} className="justify-self-end text-sm underline" onClick={() => {
          setStep(step === 'login' ? 'forgot' : 'login')
          setError(''); setNotice(''); setChallenge(undefined); setVisible(false)
        }}>{step === 'login' ? 'Forgot password?' : 'Back to sign in'}</button>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <FlowButton type="submit" text={loading ? 'Please wait…' : { login: 'Sign in', forgot: 'Send code', reset: 'Reset password', mfa: 'Verify' }[step]} className="mt-4 h-12 text-base" />
      </form>
      <p className="mt-5 text-center text-sm text-slate-700">New to Blanket Run? <a className="font-semibold underline" href={routes.register}>Create an account</a></p>
      <a href={routes.privacy} className="mt-4 block text-center text-sm underline">Privacy policy</a>
    </motion.section>
  </main>
}
