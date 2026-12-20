import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

let apiBase: string | undefined

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'production-csp',
    apply: 'build',
    configResolved(config) { apiBase = config.env.VITE_API_BASE_URL },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const api = new URL(apiBase || 'http://127.0.0.1:3000', 'https://localhost')
        if (api.protocol !== 'https:' && !(api.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(api.hostname))) {
          throw new Error('Use HTTPS for remote API endpoints.')
        }
        const policy = [
          "default-src 'self'", "base-uri 'none'", "object-src 'none'", "form-action 'self'",
          "img-src 'self' data: blob:", "font-src 'self' data:", "style-src 'self' 'unsafe-inline'",
          "connect-src 'self' https://api.open-meteo.com " + api.origin,
        ].join('; ')
        return html.replace('<head>', '<head>\n    <meta http-equiv="Content-Security-Policy" content="' + policy + '" />')
      },
    },
  }],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
})
