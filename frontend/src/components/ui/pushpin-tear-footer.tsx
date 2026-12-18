import { anchors } from '@/routes'
import { useId, useRef, useState, type ReactNode } from 'react'
import { motion, useInView, useReducedMotion } from 'framer-motion'

function tear(seed: number, progress: number) {
  const edge = Array.from({length: 101}, (_,i) => {
    const distance = Math.abs(i-50)/50
    const jag = Math.sin(i*27+seed*13)*4 + Math.cos(i*1.3+seed)*3 + Math.sin(i*.32+seed)*6
    const target = 24 + 79*distance**1.4 + jag
    const t = Math.max(0, Math.min(1, (progress-distance*.55)/.45))
    return 155+(target-155)*(1-(1-t)**3)
  })
  const sheet = 'M0 -2 ' + edge.map((y,i) => 'L'+i*10+' '+y).join(' ') + ' L1000 -2Z'
  const folds = [5,18,33,62,77,91].map((i,k) => {
    const points = edge.slice(i,i+6).map((y,j) => (i+j)*10+','+y)
    return 'M'+points.join(' L')+' L'+(i*10+19)+','+(edge[i+2]+(k%3===1 ? -15 : 24))+'Z'
  })
  return { sheet, folds }
}

export default function PushpinTearFooter({children}: {children: ReactNode}) {
  const footer = useRef<HTMLElement>(null)
  const seen = useInView(footer, {once:true, amount:.2})
  const reduce = useReducedMotion()
  const [seed,setSeed] = useState(7)
  const id = useId()
  const frames = [0,.25,.5,.75,1].map(t=>tear(seed,t))
  const transition = {delay:.48, duration:1, ease:'linear' as const}
  return <footer ref={footer} className="overflow-hidden bg-[#f3eee6] text-[#314f66]">
    <div className="bg-linear-to-b from-[#283d51] to-[#406079] px-[7vw] pt-14 pb-20 text-white">
      <motion.div initial={false} animate={{y:seen || reduce ? 0 : 16, opacity:seen || reduce ? 1 : 0}}
        transition={{duration:reduce ? 0 : .5}}>
        {children}
      </motion.div>
    </div>
    <div className="relative h-36">
      <svg aria-hidden viewBox="0 0 1000 145" preserveAspectRatio="none" className="absolute -top-px h-full w-full drop-shadow-md">
        <defs>
          <linearGradient id={id} x2="0" y2="1">
            <stop stopColor="#90a6c4"/><stop offset=".55" stopColor="#e1eafa"/><stop offset="1" stopColor="white"/>
          </linearGradient>
        </defs>
        <g key={seed}>
          <motion.path fill="#406079" stroke="white" strokeWidth="5" paintOrder="stroke" strokeLinejoin="round"
            initial={{d:frames[0].sheet}} animate={{d:reduce ? frames[4].sheet : seen ? frames.map(f=>f.sheet) : frames[0].sheet}}
            transition={reduce ? {duration:0} : transition} />
          {frames[4].folds.map((d,i)=>
            <motion.path key={i} fill={'url(#'+id+')'} className="drop-shadow-sm"
              initial={{d:frames[0].folds[i]}} animate={{d:reduce ? d : seen ? frames.map(f=>f.folds[i]) : frames[0].folds[i]}}
              transition={reduce ? {duration:0} : transition} />)}
        </g>
      </svg>
      <button type="button" aria-label="Pin a new torn edge" title="Pin a new torn edge"
        className="absolute top-0 left-1/2 h-28 w-16 -translate-x-1/2 rounded-full"
        onClick={()=>setSeed(n=>n+1)}>
        <motion.svg key={seed} viewBox="0 0 64 112" aria-hidden className="origin-bottom drop-shadow-lg"
          initial={reduce ? false : {y:-180,rotate:-22,opacity:0}} animate={reduce ? {rotate:10,y:0,opacity:1} : seen ? {y:[-180,0,-6,0],rotate:[-22,12,8,10],opacity:[0,1,1,1]} : {opacity:0}}
          transition={reduce ? {duration:0} : {duration:.68,times:[0,.7,.86,1]}}>
          <defs>
            <linearGradient id={id+'cap'}>
              <stop stopColor="#236faf"/><stop offset=".38" stopColor="#c1f6ff"/>
              <stop offset=".58" stopColor="#67cafa"/><stop offset="1" stopColor="#103d89"/>
            </linearGradient>
          </defs>
          <path d="M30 59H34L32 109Z" fill="#627790"/>
          <path d="M23 20H41Q34 43 47 55V60Q32 67 17 60V55Q30 43 23 20" fill={'url(#'+id+'cap)'}/>
          <ellipse cx="32" cy="55" rx="15" ry="4" fill="#93dbff"/>
          <path d="M9 12V23C9 35 55 35 55 23V12Z" fill={'url(#'+id+'cap)'}/>
          <ellipse cx="32" cy="12" rx="23" ry="8" fill="#8edaff" stroke="#e2fbff"/>
          <ellipse cx="25" cy="10" rx="9" ry="3" fill="white" opacity=".8"/>
        </motion.svg>
      </button>
    </div>
    <div className="px-[7vw] pb-12 text-center">
      <p className="font-hero text-3xl md:text-5xl">Share Warmth</p>
      <a href={anchors.top} className="inline-block text-[14vw] leading-none font-semibold tracking-[-.065em]">COLDFRONT</a>
      <p className="mt-6 text-sm">© {new Date().getFullYear()} COLDFRONT</p>
    </div>
  </footer>
}



