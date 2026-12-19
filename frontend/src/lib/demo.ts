export const areas = ['Salt Lake','Park Street','New Town','Garia']
export const items = ['Blankets','Jackets']
export const states = ['Available','Reserved','In transit','Delivered'] as const
export type Bundle = {id:number, area:string, item:string, qty:number, status:typeof states[number], need?:number}
export type Need = {id:number, area:string, item:string, qty:number, urgent:boolean}
export type Data = {bundles:Bundle[], needs:Need[]}

export const sample:Data = {
  needs: areas.flatMap((area,i)=>items.map((item,j)=>({
    id:i*2+j+1, area, item, qty:24+i*3+j*2, urgent:(i+j)%3===0,
  }))),
  bundles: Array.from({length:24},(_,i)=>{
    const status = states[[0,1,0,3,2,3][i%6]]
    return {id:101+i, area:areas[Math.floor(i/2)%4], item:items[i%2], qty:3+i%6,
      status, need:status==='Available'?undefined:i%8+1}
  }),
}
export function total(rows:{qty:number}[]) {
  return rows.reduce((sum,row)=>sum+row.qty,0)
}
export function remaining(n:Need, rows:Bundle[]) {
  return n.qty-total(rows.filter(b=>b.need===n.id))
}
export function matches(b:Bundle, data:Data) {
  return data.needs.filter(n=>b.status==='Available' && n.item===b.item && remaining(n,data.bundles)>=b.qty)
    .sort((a,c)=>Number(c.urgent)-Number(a.urgent) || Number(c.area===b.area)-Number(a.area===b.area))
}
function cloneSample(): Data {
  return {
    bundles: sample.bundles.map(bundle => ({ ...bundle })),
    needs: sample.needs.map(need => ({ ...need })),
  }
}

function isData(value: unknown): value is Data {
  if (!value || typeof value !== 'object') return false
  const candidate = value as { bundles?: unknown; needs?: unknown }
  if (!Array.isArray(candidate.bundles) || !Array.isArray(candidate.needs)) return false

  const validBundles = candidate.bundles.every((value: unknown) => {
    if (!value || typeof value !== 'object') return false
    const bundle = value as Partial<Bundle>
    return Number.isInteger(bundle.id) &&
      typeof bundle.area === 'string' &&
      items.includes(bundle.item ?? '') &&
      Number.isInteger(bundle.qty) && (bundle.qty ?? 0) > 0 &&
      states.includes(bundle.status as Bundle['status']) &&
      (bundle.need === undefined || Number.isInteger(bundle.need))
  })

  const validNeeds = candidate.needs.every((value: unknown) => {
    if (!value || typeof value !== 'object') return false
    const need = value as Partial<Need>
    return Number.isInteger(need.id) &&
      typeof need.area === 'string' &&
      items.includes(need.item ?? '') &&
      Number.isInteger(need.qty) && (need.qty ?? 0) > 0 &&
      typeof need.urgent === 'boolean'
  })

  return validBundles && validNeeds
}

export function readData(): Data {
  const raw = localStorage.getItem('cf.demo.v1')
  if (!raw) return cloneSample()

  try {
    const parsed: unknown = JSON.parse(raw)
    if (isData(parsed)) return parsed
  } catch {
    // Fall back to demo fixtures when browser storage contains invalid JSON.
  }

  console.warn('Saved demo data is invalid; loading the sample workspace instead.')
  return cloneSample()
}

