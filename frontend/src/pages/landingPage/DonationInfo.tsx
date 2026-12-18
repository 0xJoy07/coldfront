import FrostGlass from '@/components/ui/fancy-frost-glass'
import { anchors } from '@/routes'
import Question from '@/components/landingPage/Question'
import { ArrowDown, PackageOpen, Shirt } from 'lucide-react'

const questions = [
  ['Where should I take my donation?', 'Start with a local collection point. Ask which items it accepts, when you can drop them off and whether it has specific packing instructions. The team there groups donations for pickup.'],
  ['Can I help if I don’t have anything to donate?', 'Yes. Volunteers handle the trip between a collection point and a shelter. Before taking a pickup, check both locations and make sure you have room for the entire bundle.'],
  ['Can blankets and jackets travel together?', 'Each bundle contains one type of item and has its own ID. Keep blankets and jackets in separate bundles so the shelter can count each against the right request.'],
  ['How should a shelter update a request?', 'Update the total quantity you need, including items already delivered for that request. For example, if you received four jackets and still need six, the total is ten.'],
  ['Can two volunteers claim the same bundle?', 'Only one claim can reserve a bundle. If another volunteer reserves it first, choose a different available bundle.'],
  ['What if I can’t make a pickup?', 'Contact the coordinator before pickup. An authorized administrator can release the reservation so another volunteer can claim the bundle.'],
  ['What if a shelter needs fewer items after pickup?', 'The bundle stays in transit while a coordinator reviews the delivery. Keep the original destination until you receive and acknowledge an approved change.'],
]

export default function DonationInfo() {
  return <>
    <section id="tracking" className="bg-blue-950 px-[7vw] py-20 text-white md:py-28">
      <div className="mx-auto max-w-6xl">
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-blue-200">A sample shelter request</p>
        <h2 className="mt-5 font-hero text-5xl md:text-7xl">20 blankets requested. Five still needed.</h2>
        <p className="mt-6 max-w-2xl text-lg text-blue-100">Eight blankets have reached the shelter. Four more are on the road, and a volunteer has reserved three for pickup. Counting all three groups helps the next volunteer see what’s still missing.</p>
        <div aria-hidden className="mt-12 flex h-3 gap-1 overflow-hidden rounded-full">
          <span className="w-[40%] bg-sky-300" /><span className="w-[20%] bg-blue-400" />
          <span className="w-[15%] bg-indigo-300" /><span className="w-1/4 bg-white" />
        </div>
        <dl className="mt-7 grid grid-cols-2 gap-8 md:grid-cols-4">
          {['Delivered','In transit','Reserved','Still needed'].map((label,i) =>
            <div key={label} className="flex flex-col-reverse gap-1">
              <dt className="text-blue-100">{label}</dt>
              <dd className="text-4xl font-light">{[8,4,3,5][i]}</dd>
            </div>)}
        </dl>
        <div className="mt-12 grid gap-5 border-t border-white/25 pt-8 md:grid-cols-2 md:gap-14">
          <h3 className="font-hero text-3xl">Which bundle fits?</h3>
          <p className="leading-relaxed text-blue-100">A bundle of five blankets fills the gap. A bundle of six is too large because volunteers pick up whole bundles. A smaller bundle of two also helps, leaving three blankets for another trip.</p>
        </div>
      </div>
    </section>
    <section id="donate" className="border-b border-blue-900/10 bg-white/40 px-[7vw] py-20 md:py-28">
      <div className="mx-auto max-w-6xl">
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-blue-900">Donation guide</p>
        <h2 className="mt-5 font-hero text-5xl md:text-6xl">Before you drop off</h2>
        <p className="mt-5 max-w-2xl text-lg text-slate-700">A quick check at home saves sorting time at the collection point. Ask the team what local shelters need this week before you pack.</p>
        <div className="my-10 grid gap-6 md:grid-cols-2">
          {[
            { Icon: PackageOpen, title: 'Blankets', tips: ['Wash and dry each blanket thoroughly.', 'Check for tears, then fold blankets separately from clothing.', 'Mark the count on the bag so the team can check it at drop-off.'] },
            { Icon: Shirt, title: 'Winter jackets', tips: ['Empty the pockets and check that zips and buttons work.', 'Clean each jacket according to its care label.', 'Group jackets by size and label each bag with the size and count.'] },
          ].map(({Icon, title, tips}) => <div key={title} className="rounded-3xl border border-white bg-white/55 p-7 shadow-lg shadow-blue-900/5">
            <FrostGlass />
            <h3 className="flex items-center gap-3 font-hero text-3xl"><Icon aria-hidden className="text-blue-800" />{title}</h3>
            <ul className="mt-5 list-disc space-y-3 pl-5 text-slate-700 marker:text-blue-500">
              {tips.map(tip => <li key={tip}>{tip}</li>)}
            </ul>
          </div>)}
        </div>
        <a href={anchors.faq} className="inline-flex items-center gap-2 font-semibold text-blue-900 hover:underline">Questions about drop-off or pickup? <ArrowDown aria-hidden size={18} /></a>
      </div>
    </section>
    <section id="faq" className="mx-auto grid max-w-[1400px] gap-10 px-[7vw] py-20 md:grid-cols-[2fr_3fr] md:py-32">
      <h2 className="font-hero text-5xl md:text-6xl">Common questions</h2>
      <div className="divide-y divide-blue-900/20 border-y border-blue-900/20">
        {questions.map(([question, answer]) => <Question key={question} question={question} answer={answer} />)}
      </div>
    </section>
  </>
}



