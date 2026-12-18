import { ChevronRight } from 'lucide-react'

export default function GuideButton({ onClick }: { onClick: () => void }) {
  return <button onClick={onClick} aria-haspopup="dialog"
    className="group relative mt-7 h-13 overflow-hidden rounded-xl frost-button pr-17 pl-6 font-semibold">
    <span className="motion-safe:transition-opacity motion-safe:duration-300 motion-safe:group-hover:opacity-0">How it works</span>
    <span className="absolute inset-y-1 right-1 grid w-11 place-items-center rounded-lg bg-sky-200/60 motion-safe:transition-[width,scale] motion-safe:duration-500 motion-safe:ease-out motion-safe:group-hover:w-[calc(100%-0.5rem)] motion-safe:group-active:scale-95">
      <ChevronRight aria-hidden size={19} />
    </span>
  </button>
}

