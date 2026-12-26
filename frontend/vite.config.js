import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const target = new URL(env.VITE_API_BASE || 'http://127.0.0.1:8000/api')
  if (target.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(target.hostname)) {
    throw new Error('VITE_API_BASE must use a loopback HTTP address.')
  }
  const proxy = { '/api': target.origin }
  return {
    plugins: [react()],
    server: { host: '127.0.0.1', port: 5173, strictPort: true, proxy },
    preview: { proxy },
  }
})
