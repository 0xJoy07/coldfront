import FrostGlass from '@/components/ui/fancy-frost-glass'
import { confirmAccount, getMe, login, registerAccount, resendConfirmation, submitOnboarding } from '@/lib/auth'
import { routes } from '@/routes'
import { useState, type FormEvent } from 'react'
import { motion } from 'framer-motion'
import { ArrowLeft, Snowflake } from 'lucide-react'
import { FlowButton } from '@/components/ui/flow-button'

type AccountRole = 'VOLUNTEER' | 'SHELTER_MANAGER' | 'COLLECTION_MANAGER'
type Stage = 'register' | 'confirm' | 'onboarding' | 'pending'
const inputClass = "h-11 w-full rounded-xl border border-blue-200 bg-white/80 px-3 text-slate-900 outline-none focus:ring-2 focus:ring-blue-400"
const labelClass = "grid gap-1.5 text-sm font-semibold text-slate-800"

export default function SignUp() {
  const completing = new URLSearchParams(location.search).get('complete') === '1'
  const [stage,setStage] = useState<Stage>(completing ? 'onboarding' : 'register')
  const [email,setEmail] = useState('')
  const [password,setPassword] = useState('')
  const [displayName,setDisplayName] = useState('')
  const [phone,setPhone] = useState('')
  const [role,setRole] = useState<AccountRole>('VOLUNTEER')
  const [error,setError] = useState('')
  const [loading,setLoading] = useState(false)
  const [notice,setNotice] = useState('')

  async function handleRegister(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setLoading(true)
    const form = new FormData(event.currentTarget)
    const nextEmail = String(form.get('email')).trim().toLowerCase()
    const nextName = String(form.get('displayName')).trim()
    const nextPhone = String(form.get('phone')).trim()
    try {
      await registerAccount({email:nextEmail,password:String(form.get('password')),displayName:nextName,phone:nextPhone || undefined})
      setEmail(nextEmail); setPassword(String(form.get('password'))); setDisplayName(nextName); setPhone(nextPhone)
      setRole(String(form.get('role')) as AccountRole)
      setStage('confirm')
      setNotice('A verification code has been sent to your email address.')
    } catch(cause) { setError(cause instanceof Error ? cause.message : 'Unable to create account.') }
    finally { setLoading(false) }
  }

  async function handleConfirm(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setLoading(true)
    const code=String(new FormData(event.currentTarget).get('code'))
    try {
      await confirmAccount(email,code)
      await login(email,password)
      setStage('onboarding')
      setNotice('Email verified. Complete your account setup.')
    } catch(cause) { setError(cause instanceof Error ? cause.message : 'Verification failed.') }
    finally { setLoading(false) }
  }

  async function handleOnboarding(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(''); setLoading(true)
    const form=new FormData(event.currentTarget)
    const selectedRole=String(form.get('role')) as AccountRole
    const payload:Record<string,unknown>={
      role:selectedRole,
      displayName:String(form.get('displayName')).trim(),
      phone:String(form.get('phone')).trim() || undefined,
      regionId:String(form.get('regionId')).trim(),
    }
    if(selectedRole!=='VOLUNTEER'){
      payload.organizationName=String(form.get('organizationName')).trim()
      payload.address={
        line1:String(form.get('line1')).trim(),line2:String(form.get('line2')).trim(),
        city:String(form.get('city')).trim(),state:String(form.get('state')).trim(),
        postalCode:String(form.get('postalCode')).trim(),
      }
      payload.location={lat:Number(form.get('lat')),lng:Number(form.get('lng'))}
    }
    try {
      const profile=await submitOnboarding(payload)
      if(profile.accountStatus==='PENDING_REVIEW'){setStage('pending');return}
      location.replace(routes.dashboard)
    } catch(cause) { setError(cause instanceof Error ? cause.message : 'Unable to complete onboarding.') }
    finally { setLoading(false) }
  }

  async function handleResend(){
    setError('');setNotice('')
    try { await resendConfirmation(email);setNotice('A new verification code has been sent.') }
    catch(cause){setError(cause instanceof Error?cause.message:'Could not resend the code.')}
  }

  return <main className="relative grid min-h-svh place-items-center bg-radial from-white via-sky-100 to-[#aec3e9] px-4 py-12">
    <title>Create account | COLDFRONT</title>
    <a href={routes.home} className="absolute left-[5vw] top-7 flex items-center gap-2 font-semibold hover:underline"><ArrowLeft size={18}/> Back to home</a>
    <motion.section initial={{opacity:0,y:14}} animate={{opacity:1,y:0}} className="relative my-14 w-full max-w-2xl rounded-[2rem] border border-white bg-white/65 p-6 shadow-xl shadow-blue-900/10 backdrop-blur-xl sm:p-9">
      <FrostGlass coverage={.2}/>
      <div className="flex items-center justify-center gap-2 font-semibold tracking-wider"><Snowflake className="text-blue-700"/> COLDFRONT</div>
      {stage==='register' && <>
        <h1 className="mt-5 text-center font-hero text-4xl">Create your account</h1>
        <p className="mt-2 text-center text-slate-600">Join the winter relief network.</p>
        <form onSubmit={handleRegister} className="mt-7 grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>Full name<input className={inputClass} name="displayName" required maxLength={80} autoComplete="name"/></label>
          <label className={labelClass}>Phone (optional)<input className={inputClass} name="phone" type="tel" placeholder="+919876543210" autoComplete="tel"/></label>
          <label className={labelClass+" sm:col-span-2"}>Email address<input className={inputClass} name="email" type="email" required autoComplete="email" onChange={e=>setEmail(e.target.value)}/></label>
          <label className={labelClass+" sm:col-span-2"}>Password<input className={inputClass} name="password" type="password" required minLength={10} autoComplete="new-password"/><span className="font-normal text-slate-600">At least 10 characters, including uppercase, lowercase, number and symbol.</span></label>
          <label className={labelClass+" sm:col-span-2"}>I am registering as
            <select className={inputClass} name="role" value={role} onChange={e=>setRole(e.target.value as AccountRole)}>
              <option value="VOLUNTEER">Volunteer</option><option value="SHELTER_MANAGER">Shelter</option><option value="COLLECTION_MANAGER">Collection point</option>
            </select>
          </label>
          {error&&<p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2"><FlowButton type="submit" text={loading?'Creating account...':'Create account'} className="h-12 w-full text-base"/></div>
        </form>
      </>}
      {stage==='confirm' && <>
        <h1 className="mt-5 text-center font-hero text-4xl">Verify your email</h1>
        <p className="mt-2 text-center text-slate-600">Enter the verification code sent to {email}.</p>
        <form onSubmit={handleConfirm} className="mx-auto mt-7 grid max-w-sm gap-4">
          <label className={labelClass}>Verification code<input className={inputClass} name="code" required autoComplete="one-time-code" inputMode="numeric"/></label>
          {notice&&<p className="text-sm text-emerald-800">{notice}</p>}
          {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
          <FlowButton type="submit" text={loading?'Verifying...':'Verify email'} className="h-12 text-base"/>
          <button type="button" onClick={handleResend} className="text-sm font-semibold underline">Resend code</button>
        </form>
      </>}
      {stage==='onboarding' && <>
        <h1 className="mt-5 text-center font-hero text-4xl">Complete your profile</h1>
        <p className="mt-2 text-center text-slate-600">Choose how you want to participate in Blanket Run.</p>
        <form onSubmit={handleOnboarding} className="mt-7 grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>Full name<input className={inputClass} name="displayName" required maxLength={80} defaultValue={displayName}/></label>
          <label className={labelClass}>Phone<input className={inputClass} name="phone" type="tel" placeholder="+919876543210" defaultValue={phone}/></label>
          <label className={labelClass+" sm:col-span-2"}>Account type
            <select className={inputClass} name="role" value={role} onChange={e=>setRole(e.target.value as AccountRole)}>
              <option value="VOLUNTEER">Volunteer</option><option value="SHELTER_MANAGER">Shelter</option><option value="COLLECTION_MANAGER">Collection point</option>
            </select>
          </label>
          <label className={labelClass+" sm:col-span-2"}>Service region ID<input className={inputClass} name="regionId" required defaultValue="KOLKATA-CENTRAL" placeholder="KOLKATA-CENTRAL"/></label>
          {role!=='VOLUNTEER'&&<>
            <label className={labelClass+" sm:col-span-2"}>Organization / centre name<input className={inputClass} name="organizationName" required maxLength={120}/></label>
            <label className={labelClass+" sm:col-span-2"}>Address line<input className={inputClass} name="line1" required maxLength={120}/></label>
            <label className={labelClass}>City<input className={inputClass} name="city" required defaultValue="Kolkata"/></label>
            <label className={labelClass}>State<input className={inputClass} name="state" required defaultValue="West Bengal"/></label>
            <label className={labelClass}>Postal code<input className={inputClass} name="postalCode" required maxLength={12}/></label>
            <label className={labelClass}>Address line 2 (optional)<input className={inputClass} name="line2" maxLength={120}/></label>
            <label className={labelClass}>Latitude<input className={inputClass} name="lat" type="number" step="any" min="-90" max="90" required defaultValue="22.5726"/></label>
            <label className={labelClass}>Longitude<input className={inputClass} name="lng" type="number" step="any" min="-180" max="180" required defaultValue="88.3639"/></label>
            <p className="text-xs font-normal text-slate-600 sm:col-span-2">Use the centre's actual map coordinates. Organization accounts remain inactive until an administrator reviews them.</p>
          </>}
          {error&&<p role="alert" className="text-sm text-red-700 sm:col-span-2">{error}</p>}
          <div className="sm:col-span-2"><FlowButton type="submit" text={loading?'Saving profile...':'Finish onboarding'} className="h-12 w-full text-base"/></div>
        </form>
      </>}
      {stage==='pending'&&<div className="py-10 text-center">
        <h1 className="font-hero text-4xl">Application submitted</h1>
        <p className="mt-3 text-slate-700">Your organization account is awaiting administrator approval. You can sign in again after it has been reviewed.</p>
        <a href={routes.login} className="mt-6 inline-block font-semibold underline">Return to sign in</a>
      </div>}
      <p className="mt-6 text-center text-sm text-slate-700">Already have an account? <a href={routes.login} className="font-semibold underline">Sign in</a></p>
    </motion.section>
  </main>
}
