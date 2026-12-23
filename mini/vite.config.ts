import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/app/', // the API serves the build from here
  plugins: [react()],
  server: { port: 3001, proxy: { '/api': 'http://localhost:4000' } },
});
