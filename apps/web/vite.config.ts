import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // API_PROXY lets a second dev server point at another API instance (default: wrangler on 8788).
  server: { port: 5173, proxy: { '/api': process.env.API_PROXY ?? 'http://localhost:8788' } },
});
