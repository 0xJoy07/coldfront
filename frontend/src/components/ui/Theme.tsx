import { Moon, Sun } from 'lucide-react'
import { useState } from 'react'

const root = document.documentElement
root.classList.toggle('dark',localStorage.getItem('cf.theme')==='dark')

export default function Theme() {
  const [dark,setDark] = useState(root.classList.contains('dark'))
  const Icon = dark ? Sun : Moon
  return <button type="button" className="frost-button fixed right-4 bottom-6 z-50 grid size-11 place-items-center rounded-full shadow-lg"
    aria-label={dark?'Switch to light mode':'Switch to dark mode'}
    onClick={event=>{
      const flip = ()=>{
        root.classList.toggle('dark',!dark)
        localStorage.setItem('cf.theme',dark?'light':'dark')
        setDark(!dark)
      }
      if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return flip()
      const box = event.currentTarget.getBoundingClientRect()
      root.style.setProperty('--origin',(box.x+22)+'px '+(box.y+22)+'px')
      document.startViewTransition(flip)
    }}><Icon size={19}/></button>
}
