import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Only our own files may run, and the token can only travel to Google Apps Script. */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "manifest-src 'self'",
  "worker-src 'self'",
  "connect-src 'self' https://script.google.com https://script.googleusercontent.com",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const contentPolicy: Plugin = {
  name: 'content-policy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
};

/** Writes sw.js with the list of built files. Its version changes whenever any of them does. */
const serviceWorker: Plugin = {
  name: 'service-worker',
  apply: 'build',
  closeBundle() {
    const dist = join(import.meta.dirname, 'dist');
    const files = (readdirSync(dist, { recursive: true, withFileTypes: true }) as import('node:fs').Dirent[])
      .filter((f) => f.isFile() && f.name !== 'sw.js')
      .map((f) => relative(dist, join(f.parentPath, f.name)))
      .sort();
    const source = readFileSync(join(import.meta.dirname, 'sw.js'), 'utf8');
    const hash = createHash('sha256').update(source);
    for (const f of files) hash.update(f).update(readFileSync(join(dist, f)));
    writeFileSync(
      join(dist, 'sw.js'),
      source.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files.map((f) => `./${f}`))),
    );
  },
};

/** `npm run dev` only: the real API code over an in-memory Sheet, at /fake-api. */
const fakeApi: Plugin = {
  name: 'fake-api',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/fake-api', async (req, res) => {
      const { answer } = await server.ssrLoadModule('/dev/fake-api.ts');
      let body = '';
      for await (const chunk of req) body += chunk;
      res.setHeader('Content-Type', 'application/json');
      setTimeout(() => res.end(answer(body)), 600);
    });
  },
};

const commit = () => {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
};

export default defineConfig({
  root: import.meta.dirname,
  base: './',
  plugins: [contentPolicy, serviceWorker, fakeApi],
  define: { __BUILD__: JSON.stringify(commit()) },
  build: { target: 'es2022', modulePreload: false },
  server: { port: 5173, strictPort: true, fs: { allow: ['..'] } },
  preview: { port: 4173, strictPort: true },
});
