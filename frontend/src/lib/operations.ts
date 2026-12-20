import { request } from './auth.js'

type Match = { bundleId: string; needId: string; shelterName: string; quantity: number; category: string; distanceKm: number; priority: string }
type Claim = { claimId: string; status: string; quantity: number; reservedUntil?: string; expiredAt?: string; bundleId: string }
type Application = { userId: string; displayName: string; role: string; email: string }
type Site = { name: string; status: string; collectionPointId?: string; shelterId?: string }
type Stock = { bundleId: string; category: string; quantity: number; status: string; collectionPointId: string }
type Need = { needId: string; category: string; requestedQty: number; remainingQty: number; priority: string; version: number; shelterId: string }

export const matches = async () => (await request<{matches: Match[]}>('/v1/matches')).matches
export const claims = () => request<Claim[]>('/v1/claims')
export const applications = () => request<Application[]>('/v1/admin/onboarding')
export const sites = (shelter: boolean) => request<Site[]>(shelter ? '/v1/shelters' : '/v1/collection-points')
export const stock = () => request<Stock[]>('/v1/inventory')
export const needs = () => request<Need[]>('/v1/shelters/needs')

export function claimAction(path: string, data: object, key: string) {
  return request<Claim>('/v1/claims' + path, {
    method: 'POST', headers: { 'Idempotency-Key': key }, body: JSON.stringify(data),
  })
}

export function review(userId: string, decision: 'APPROVED' | 'REJECTED') {
  return request('/v1/admin/onboarding/' + encodeURIComponent(userId), {
    method: 'PATCH', body: JSON.stringify({ decision }),
  })
}

export function publish(site: string, category: string, quantity: number, priority?: string) {
  const body = priority ? { shelterId: site, category, requestedQty: quantity, priority }
    : { collectionPointId: site, category, quantity }
  return request(priority ? '/v1/shelters/needs' : '/v1/inventory', { method: 'POST', body: JSON.stringify(body) })
}

export function revise(need: Need, requestedQty: number) {
  return request('/v1/shelters/needs/' + encodeURIComponent(need.needId), {
    method: 'PATCH', body: JSON.stringify({ requestedQty, version: need.version }),
  })
}
