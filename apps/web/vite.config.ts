import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // API_PROXY lets a second dev server point at another API instance (default: wrangler on 8788).
  server: { port: 5173, proxy: { '/api': process.env.API_PROXY ?? 'http://localhost:8788' } },
  build: {
    rolldownOptions: {
      output: {
        // Stable vendor chunks: they only change when dependencies change, so repeat visits after a deploy
        // re-download just the app code. Libraries are named explicitly so lazy-only ones (SheetJS, MSAL)
        // stay in their own on-demand chunks.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/ },
            {
              name: 'libs',
              test: /node_modules[\\/](@tanstack|react-hook-form|@hookform|zod)[\\/]/,
            },
          ],
        },
      },
    },
  },
});
