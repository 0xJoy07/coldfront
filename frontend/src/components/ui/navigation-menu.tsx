import { routes } from '@/routes'
import { NavigationMenu as Menu } from 'radix-ui'
import { ChevronDown, MenuIcon } from 'lucide-react'
import { cva } from 'class-variance-authority'
import type { ReactNode } from 'react'

export const navStyle = cva('flex items-center gap-1 rounded-full px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-white/80 hover:text-slate-800 data-[state=open]:bg-white data-[state=open]:text-slate-800', {
  variants: { outlined: { true: 'frost-button max-sm:px-3' } },
})

export function NavigationMenu({ children, value, onChange }: { children: ReactNode, value: string, onChange: (value: string) => void }) {
  return <Menu.Root value={value} onValueChange={onChange} aria-label="Main" className="relative z-10">
    <Menu.List className="flex items-center gap-2">
      <Menu.Item className="hidden sm:block">
        <Menu.Link href={routes.home} aria-current="page" className={navStyle()}>Home</Menu.Link>
      </Menu.Item>
      <Menu.Item>
        <Menu.Trigger className={navStyle({ outlined: true }) + ' group'}>
          <MenuIcon aria-hidden size={16} className="sm:hidden" /><span className="max-sm:sr-only">Get involved</span> <ChevronDown aria-hidden size={16} className="hidden sm:block motion-safe:transition-transform group-data-[state=open]:rotate-180"/>
        </Menu.Trigger>
        <Menu.Content className="nav-panel absolute -right-[5.75rem] sm:right-0 top-full mt-2 w-[min(90vw,21rem)] origin-top-right rounded-2xl border border-white bg-white/95 p-2 shadow-xl shadow-slate-900/10 backdrop-blur-lg">
          {children}
        </Menu.Content>
      </Menu.Item>
    </Menu.List>
  </Menu.Root>
}

export const NavigationMenuLink = Menu.Link




