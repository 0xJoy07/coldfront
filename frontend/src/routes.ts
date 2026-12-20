export const routes = {
  home: '/', login: '/sign-in', register: '/register', privacy: '/privacy', terms: '/terms', help: '/help',
  dashboard: '/dashboard', inventory: '/dashboard/inventory', needs: '/dashboard/shelters',
  matches: '/dashboard/matches', deliveries: '/dashboard/deliveries',
  reviews: '/dashboard/reviews', areas: '/dashboard/areas', reports: '/dashboard/reports', settings: '/dashboard/settings',
} as const

export const anchors = {
  top: '#top', collection: '#collection-points', tracking: '#tracking', shelters: '#shelters',
  faq: '#faq', volunteers: '#volunteers', donate: '#donate',
}

export const path = location.pathname.replace(/\/+$/, '') || routes.home
