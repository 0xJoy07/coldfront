import { anchors } from '@/routes'
import { routes } from '@/routes'
import PushpinTearFooter from '@/components/ui/pushpin-tear-footer'
import { ArrowUp, Snowflake } from 'lucide-react'

export default function Footer() {
  return <PushpinTearFooter>
    <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-10">
      <div>
        <a className="flex items-center gap-2 text-2xl font-semibold" href={anchors.top}>
          <Snowflake aria-hidden className="text-sky-200" /> COLDFRONT
        </a>
        <p className="mt-3 max-w-xs text-blue-100">Connecting local donations with shelters that need blankets and jackets.</p>
      </div>
      <nav aria-label="Footer" className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm font-semibold [&_a:hover]:underline">
        <a href={anchors.collection}>Collection points</a>
        <a href={anchors.tracking}>Delivery tracking</a>
        <a href={anchors.shelters}>Shelters</a>
        <a href={anchors.faq}>FAQs</a>
        <a href={anchors.volunteers}>Volunteers</a>
        <a href={anchors.donate}>Donation guide</a>
        <a className="flex items-center gap-1" href={anchors.top}>Back to top <ArrowUp size={16} aria-hidden /></a>
        <a href={routes.help}>Help center</a>
        <a href={routes.privacy}>Privacy policy</a>
        <a href={routes.terms}>Terms of use</a>
      </nav>
    </div>
  </PushpinTearFooter>
}


