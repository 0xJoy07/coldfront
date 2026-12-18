import { ArrowRight } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export function FlowButton({ text, className, ...props }: ComponentProps<'button'> & { text: string }) {
  const arrow = 'absolute motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-[cubic-bezier(.34,1.56,.64,1)]'
  return <button type="button" {...props} className={cn(
    'frost-button group relative flex items-center justify-center overflow-hidden rounded-full px-6 py-2.5 text-sm font-semibold hover:rounded-xl focus-visible:rounded-xl motion-safe:transition-all motion-safe:duration-500 motion-safe:active:scale-95 sm:px-8',
    className,
  )}>
    <span aria-hidden className="absolute aspect-square w-[120%] scale-0 rounded-full bg-sky-200/70 group-hover:scale-100 group-focus-visible:scale-100 motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-[cubic-bezier(.19,1,.22,1)]" />
    <ArrowRight aria-hidden size={16} className={cn(arrow, 'left-3 -translate-x-10 group-hover:translate-x-0 group-focus-visible:translate-x-0')} />
    <span className="relative -translate-x-3 group-hover:translate-x-3 group-focus-visible:translate-x-3 motion-safe:transition-transform motion-safe:duration-500">{text}</span>
    <ArrowRight aria-hidden size={16} className={cn(arrow, 'right-3 group-hover:translate-x-10 group-focus-visible:translate-x-10')} />
  </button>
}
