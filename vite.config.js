import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const r = (p) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  server: { port: 5173, strictPort: true },
  build: {
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: { main: r('./index.html'), play: r('./play/index.html') },
    },
  },
});
