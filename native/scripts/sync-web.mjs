import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const out = resolve(here, '..', 'www');

const files = [
  'index.html',
  'styles.css',
  'app.js',
  'manifest.json',
  'icon-192.png',
  'icon-512.png',
  'lib/zip.js'
];

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

let bytes = 0;
for (const rel of files) {
  const src = join(root, rel);
  const dst = join(out, rel);
  await mkdir(dirname(dst), { recursive: true });
  await cp(src, dst);
  bytes += (await stat(dst)).size;
}

const entries = await readdir(out, { withFileTypes: true, recursive: true });
const count = entries.filter((e) => e.isFile()).length;
console.log(`www/ listo: ${count} archivos, ${(bytes / 1024).toFixed(1)} KB`);
