import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { UserRole } from '@/lib/auth'
import * as api from '@/lib/operations'
import { routes } from '@/routes'

export const rolePages: Record<UserRole, string[]> = {
  ADMIN: [routes.reviews], VOLUNTEER: [routes.matches, routes.deliveries],
  SHELTER_MANAGER: [routes.needs], COLLECTION_MANAGER: [routes.inventory], DONOR: [],
}

async function load(path: string) {
  if (path === routes.matches) return { matches: await api.matches() }
  if (path === routes.deliveries) return { claims: await api.claims() }
  if (path === routes.reviews) return { applications: await api.applications() }
  const shelter = path === routes.needs
  const [sites, rows] = await Promise.all([api.sites(shelter), shelter ? api.needs() : api.stock()])
  return { sites, rows }
}

function Row({ title, info, children }: { title: string; info: string; children?: ReactNode }) {
  return <article className="panel flex flex-wrap items-center justify-between gap-4">
    <div><h2>{title}</h2><p className="mt-1 text-sm">{info}</p></div>
    <div className="flex flex-wrap gap-2">{children}</div>
  </article>
}

export default function LiveOperations({ role, path }: { role: UserRole; path: string }) {
  const target = path === routes.dashboard ? rolePages[role][0] : path
  const [data, setData] = useState<Awaited<ReturnType<typeof load>>>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, refresh] = useState(0)
  const [busy, setBusy] = useState(true)
  const keys = useRef(new Map<string, string>())

  useEffect(() => {
    if (!target) return
    let current = true
    setBusy(true)
    setError('')
    load(target).then(value => { if (current) setData(value) })
      .catch(err => { if (current) setError(err.message) })
      .finally(() => { if (current) setBusy(false) })
    return () => { current = false }
  }, [target, revision])

  async function save(action: () => Promise<unknown>, message: string) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
      setNotice(message)
      setData(undefined)
      refresh(n => n + 1)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check the latest data before retrying.')
      setBusy(false)
    }
  }

  function claim(action: string, payload: object = {}) {
    const id = action + JSON.stringify(payload)
    const key = keys.current.get(id) ?? crypto.randomUUID()
    keys.current.set(id, key)
    return save(async () => {
      await api.claimAction(action, payload, key)
      keys.current.delete(id)
    }, action ? 'Delivery updated.' : 'Reserved. Open Deliveries for pickup.')
  }

  if (!target) return <p>No operations are assigned to this account.</p>
  const shelter = target === routes.needs
  const active = data?.sites?.filter(site => site.status === 'ACTIVE')
  const rows = data?.matches ?? data?.claims ?? data?.applications ?? data?.rows
  return <>
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">{({[routes.matches]:'Available matches', [routes.deliveries]:'Your deliveries',
        [routes.reviews]:'Pending applications', [routes.needs]:'Shelter needs', [routes.inventory]:'Inventory'})[target]}</h2>
      <button className="action" disabled={busy} onClick={() => refresh(n => n + 1)}>Refresh</button>
    </div>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error} <a className="underline" href={routes.login}>Sign in again</a></p>}
    {busy && <p role="status">Updating…</p>}
    <fieldset disabled={busy} className="grid min-w-0 gap-4">
      {active && (active.length ? <form className="panel grid gap-3 sm:grid-cols-2" onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        void save(() => api.publish(String(form.get('site')), String(form.get('category')), Number(form.get('qty')),
          shelter ? String(form.get('priority')) : undefined), shelter ? 'Need published.' : 'Inventory added.')
      }}>
        <label>Location<select name="site" required>{active.map(site => {
          const id = site.shelterId ?? site.collectionPointId
          return <option key={id} value={id}>{site.name}</option>
        })}</select></label>
        <label>Item<select name="category"><option value="BLANKET">Blankets</option><option value="JACKET">Jackets</option></select></label>
        <label>Quantity<input name="qty" type="number" min="1" max={shelter ? 1000000 : 100000} required/></label>
        {shelter && <label>Priority<select name="priority" defaultValue="MEDIUM">{['LOW','MEDIUM','HIGH','CRITICAL'].map(p => <option key={p}>{p}</option>)}</select></label>}
        <button className="action">{shelter ? 'Publish need' : 'Add inventory'}</button>
      </form> : <p>No approved locations are available.</p>)}
      {rows?.length === 0 && <p className="panel">No records to show.</p>}
      {data?.rows?.map(row => 'needId' in row ?
        <Row key={row.needId} title={row.category} info={row.remainingQty + ' remaining · ' + row.priority}>
          <form className="flex gap-2" onSubmit={event => {
            event.preventDefault()
            const qty = Number(new FormData(event.currentTarget).get('qty'))
            void save(() => api.revise(row, qty), 'Need updated.')
          }}><input aria-label="Requested quantity" name="qty" type="number" min="1" required defaultValue={row.requestedQty}/>
          <button className="action">Update</button></form>
        </Row> : <Row key={row.bundleId} title={row.quantity + ' × ' + row.category} info={row.status + ' · ' + row.bundleId}/>)}
      {data?.matches?.map(m => <Row key={m.bundleId} title={m.shelterName}
        info={m.quantity + ' × ' + m.category + ' · ' + m.distanceKm + ' km · ' + m.priority}>
        <button className="action" onClick={() => claim('', { bundleId: m.bundleId, needId: m.needId })}>Reserve</button>
      </Row>)}
      {data?.claims?.map(c => {
        const act = (name: string) => claim('/' + encodeURIComponent(c.claimId) + '/' + name)
        return <Row key={c.claimId} title={c.quantity + ' items · ' + (c.expiredAt ? 'EXPIRED' : c.status)}
          info={c.bundleId + (c.reservedUntil ? ' · Pick up by ' + new Date(c.reservedUntil).toLocaleString() : '')}>
          {c.status === 'RESERVED' && <>
            <button className="action" onClick={() => act('pickup')}>Confirm pickup</button>
            <button className="action" onClick={() => act('cancel')}>Cancel</button>
          </>}
          {c.status === 'IN_TRANSIT' && <button className="action" onClick={() => act('delivery')}>Confirm delivery</button>}
        </Row>
      })}
      {data?.applications?.map(a => <Row key={a.userId} title={a.displayName} info={a.role + ' · ' + a.email}>
        {(['APPROVED','REJECTED'] as const).map(decision => {
          const label = decision === 'APPROVED' ? 'Approve' : 'Reject'
          return <button key={decision} className="action" onClick={() => {
            if (confirm(label + ' ' + a.email + '?')) void save(() => api.review(a.userId, decision), 'Decision saved.')
          }}>{label}</button>
        })}
      </Row>)}
    </fieldset>
  </>
}
