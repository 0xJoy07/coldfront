import { routes } from '@/routes'
import { FlowButton } from '@/components/ui/flow-button'
import { useState } from 'react'
import { Snowflake } from 'lucide-react'
import { NavigationMenu, NavigationMenuLink } from '@/components/ui/navigation-menu'
import { roles } from './rolesData'

export default function Navbar({ onSelect }: { onSelect: (title: string) => void }) {

  const [menu, setMenu] = useState('')
  return <header className="flex items-center justify-between text-white">
    <a href={routes.home} className="flex items-center gap-1 text-lg font-semibold tracking-tight sm:gap-2 sm:text-2xl">
      <Snowflake aria-hidden className="size-6 text-sky-300 sm:size-8" /> COLDFRONT
    </a>
    <div className="flex items-center gap-1 sm:gap-4">
    <NavigationMenu value={menu} onChange={setMenu}>
      {roles.map(({ Icon, title, action }) =>
        <NavigationMenuLink key={title} asChild onSelect={() => { setMenu(''); onSelect(title) }}>
          <button aria-haspopup="dialog" className="flex w-full items-center gap-4 rounded-xl p-3 text-left hover:bg-slate-100 focus-visible:bg-slate-100">
            <Icon aria-hidden className="text-slate-500" />
            <span><strong className="block font-semibold text-slate-800">{title}</strong>
              <span className="text-sm text-slate-500">{action}</span>
            </span>
          </button>
        </NavigationMenuLink>
      )}
    </NavigationMenu>
      <FlowButton text="Login" onClick={() => window.location.assign(routes.login)} />
    </div>

  </header>
}





