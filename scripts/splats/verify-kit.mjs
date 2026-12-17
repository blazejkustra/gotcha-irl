import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo] = process.argv.slice(2);
const splatsDir = join(repo, 'assets/splats');
const kitSplats = join(repo, 'node_modules/@typegpu/kit/dist/render/splats.js');
const splats = await import(pathToFileURL(kitSplats).href);
const manifest = JSON.parse(readFileSync(join(splatsDir, 'manifest.json'), 'utf8'));

const fmt = (v) => Array.from(v, (n) => n.toFixed(3)).join(', ');

async function verify(entry) {
  const path = join(splatsDir, entry.file);
  const data = await splats.read(new Uint8Array(readFileSync(path)));
  const bytes = statSync(path).size;
  const { min, max } = data.bounds;
  const ok = bytes === entry.bytes ? 'ok' : `MISMATCH manifest=${entry.bytes}`;
  console.log(`${entry.slug}: count=${data.count} bytes=${bytes} (${ok})`);
  console.log(`  kit bounds min=[${fmt(min)}] max=[${fmt(max)}]`);
}

for (const entry of manifest) await verify(entry);
