import { defineConfig } from 'vite'
import { apiPlugin } from './server/api.ts'

import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  server: {
    port: 3000,
    strictPort: true,
  },
  preview: {
    port: 3000,
    strictPort: true,
  },
  plugins: [apiPlugin(), cloudflare()],
})
