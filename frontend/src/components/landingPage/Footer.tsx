import PushpinTearFooter from '@/components/ui/pushpin-tear-footer'
import { ArrowUp, Snowflake } from 'lucide-react'

export default function Footer() {
  return <PushpinTearFooter>
    <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-10">
      <div>
        <a className="flex items-center gap-2 text-2xl font-semibold" href="#top">
          <Snowflake aria-hidden className="text-sky-200" /> COLDFRONT
        </a>
        <p className="mt-3 max-w-xs text-blue-100">Connecting local donations with shelters that need blankets and jackets.</p>
      </div>
      <nav aria-label="Footer" className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm font-semibold [&_a:hover]:underline">
        <a href="#collection-points">Collection points</a>
        <a href="#tracking">Delivery tracking</a>
        <a href="#shelters">Shelters</a>
        <a href="#faq">FAQs</a>
        <a href="#volunteers">Volunteers</a>
        <a href="#donate">Donation guide</a>
        <a className="flex items-center gap-1" href="#top">Back to top <ArrowUp size={16} aria-hidden /></a>
      </nav>
    </div>
  </PushpinTearFooter>
}

