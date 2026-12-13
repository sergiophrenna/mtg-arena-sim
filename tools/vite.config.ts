import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { fileURLToPath } from 'node:url'
const here = fileURLToPath(new URL('.', import.meta.url))
export default defineConfig({
  root: here,
  plugins: [react(), viteSingleFile()],
  css: { postcss: here },
  build: { outDir: here + 'dist', emptyOutDir: true },
})
