import { useId, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Plus } from 'lucide-react'

export default function Question({ question, answer }: { question: string, answer: string }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const reduce = useReducedMotion()
  return <div>
    <h3>
      <button aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between gap-6 py-6 text-left text-lg font-semibold">
        {question}
        <motion.span animate={{rotate: open ? 45 : 0}} transition={{duration: reduce ? 0 : .28}}>
          <Plus aria-hidden />
        </motion.span>
      </button>
    </h3>
    <motion.div id={id} aria-hidden={!open} initial={false} className="overflow-hidden"
      animate={{height: open ? 'auto' : 0, opacity: open ? 1 : 0}}
      transition={{duration: reduce ? 0 : .38, ease: [.22,1,.36,1]}}>
      <p className="max-w-xl pb-6 leading-relaxed text-slate-700">{answer}</p>
    </motion.div>
  </div>
}
