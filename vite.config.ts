import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

if (process.env.VERCEL_GIT_COMMIT_REF === 'iphone-qa' &&
    process.env.VITE_SUPABASE_URL !== 'https://ipozahulbphrgvzoikss.supabase.co') {
  throw new Error('iPhone QA requires the zang-test Supabase project.');
}

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
})
