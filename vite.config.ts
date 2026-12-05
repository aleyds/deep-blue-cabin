import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { aiProxy } from './server/aiProxy'
import { audioLibrary } from './server/audioLibrary'
const fishTtsProxy={target:'https://api.fish.audio',changeOrigin:true,secure:true,timeout:30000,proxyTimeout:30000,rewrite:()=>'/v1/tts'}
export default defineConfig({
  plugins: [react(), tailwind(), aiProxy(), audioLibrary()],
  server: { host: '127.0.0.1', proxy:{'/api/fish-tts':fishTtsProxy} },
  preview: { host: '127.0.0.1', proxy:{'/api/fish-tts':fishTtsProxy} },
  build: { rollupOptions: { output: { manualChunks: { three: ['three'] } } }, chunkSizeWarningLimit: 760 },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
})
