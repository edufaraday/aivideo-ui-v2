import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

/* Where the site is served from. Locally '/', on GitHub Pages '/<repo>/' (the deploy workflow sets BASE_PATH). */
const base = process.env.BASE_PATH || '/';

/* The demo data and a few screens point at files in public/ with root paths ('/media/…', '/fonts/…', '/logo.svg').
   Under a sub-path those need the base in front; this rewrites them at build time so the source stays simple. */
function rebasePublicPaths(): Plugin {
  return {
    name: 'rebase-public-paths',
    enforce: 'pre',
    transform(code, id) {
      if (base === '/' || !/\/src\/.*\.[jt]sx?$/.test(id)) return null;
      const out = code.replace(/(['"`])\/(media|fonts|logo\.svg|llms\.txt)(?=[/'"`#])/g, (_m, q: string, p: string) => `${q}${base}${p}`);
      return out === code ? null : { code: out, map: null };
    },
  };
}

// UI v2: an experiment beside the main version (port 5207). Own port, own dependency cache.
export default defineConfig({
  base,
  plugins: [rebasePublicPaths(), react()],
  cacheDir: '.vite-v2',
  server: { port: 5208, strictPort: true },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
});
