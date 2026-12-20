import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import GuideButton from './GuideButton'
import { roles } from './rolesData'

export default function Roles({ guide, setGuide }: { guide: string | null, setGuide: (guide: string | null) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (guide !== null) dialog.current?.showModal()
  }, [guide])
  return <>
    <GuideButton onClick={() => setGuide('all')} />
    <ul className="mt-[3svh] md:mt-[5svh] grid w-full max-w-3xl grid-cols-3 divide-x divide-white/20 text-center">
      {roles.map(({ Icon, title, action }) => <li key={title}>
        <Icon className="mx-auto mb-2 text-sky-300" strokeWidth={1.5} size={27}/>
        <h2 className="text-sm font-semibold text-white md:text-lg">{title}</h2>
        <p className="text-xs text-white/60 md:text-sm">{action}</p>
      </li>)}
    </ul>
    <dialog onClose={() => setGuide(null)} ref={dialog} aria-labelledby="guide" className="m-auto w-[90vw] max-w-md rounded-3xl bg-background p-7 text-foreground backdrop:bg-primary/30 backdrop:backdrop-blur-sm">
      <div className="flex items-center justify-between">
        <h2 id="guide" className="text-2xl font-semibold">{guide === 'all' ? 'How COLDFRONT works' : guide}</h2>
        <button aria-label="Close" className="p-2" onClick={() => dialog.current?.close()}><X /></button>
      </div>
      {roles.filter(role => guide === 'all' || role.title === guide).map(({ title, detail }) => <div key={title} className="mt-5">
        {guide === 'all' && <h3 className="font-semibold">{title}</h3>}
        <p className="text-slate-600">{detail}</p>
      </div>)}
    </dialog>
  </>
}


