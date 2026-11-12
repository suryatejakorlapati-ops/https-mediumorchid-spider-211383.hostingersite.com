import { defineConfig } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import babel from '@rolldown/plugin-babel'

// https://vite.dev/config/
export default defineConfig({
  // package.json and the private environment file live one directory above
  // Vite's application root.
  envDir: '..',
  build: {
    // Build before deployment so the Express package contains the SPA at server/public.
    outDir: '../../server/public',
    // Keep prior hashed chunks to support already-open browser tabs across deployments.
    emptyOutDir: false,
  },
  server: {
    proxy: { '/api': { target: 'http://localhost:5000', changeOrigin: true } },
  },
  resolve: {
    // The package manifest lives in /client while Vite's source root is
    // /client/vite-project. Always bundle a single React runtime.
    dedupe: ['react', 'react-dom'],
  },
  plugins: [
    react(),
    tailwindcss(),
    babel({ presets: [reactCompilerPreset()] })
  ],
})
