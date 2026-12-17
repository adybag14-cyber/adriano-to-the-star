#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Stable Ruffle self-hosted release, authenticated by package-lock.json and
// byte-checked against the matching upstream GitHub release before vendoring.
// Source: https://github.com/ruffle-rs/ruffle/releases/tag/v0.8.0
const version = '0.8.0';
const pins = Object.freeze({
  'LICENSE_APACHE': '62c7a1e35f56406896d7aa7ca52d0cc0d272ac022b5d2796e7d6905db8a3636a',
  'LICENSE_MIT': '4de9338a7879c68e911742a7d691f0797ff1ef8d8a6fb978b0c711e258fe959c',
  'README.md': 'cdbeefd04e27a2fe80f735210fa4c054e376802eb43a16d9b6eeae78500f2bde',
  'THIRD-PARTY-NOTICES.md': '83e0a3ea1690281ca2c70f92c17dff9a05f110c0100242478a89bb0a06e815a3',
  'package.json': '79c2054a33ff53361caa32042d575d625ede79234c33ee095cdad529bd8ab80a',
  'ruffle.js': '3abfdeee9373e3ad654973d31cbb255d75dfdcbf44124d5d9882f026d99bc8b7',
  'ruffle.js.map': 'f8b42617ccfc181682348f817044834b718f1778a01883b94a304cfb688a6ea9',
  'ruffle_web-wasm_mvp_bg.UMWKJ7EM.wasm': '070f9859d2ebe421388cc437ccf950fe98c344850ba91faf340730a00e14df44',
  'ruffle_web_bg.QDRSAAAZ.wasm': 'ab23c8d226603425f4f4b620aa035c64df46dba9e8149e7e33ef54e0a25547cb'
});
const notice = 'THIRD-PARTY-NOTICES.md';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dependency = join(root, 'node_modules', '@ruffle-rs', 'ruffle');
const destination = join(root, 'public', 'vendor', 'ruffle', version);

async function pin(file, key) {
  if (!(await lstat(file)).isFile()) throw new Error(`Expected a regular file for Ruffle: ${file}`);
  const bytes = await readFile(file);
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (hash !== pins[key]) throw new Error(`Ruffle ${version} byte verification failed: ${key}`);
  return bytes;
}

try {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== '--verify')) {
    throw new Error('Usage: node scripts/vendor-ruffle.mjs [--verify]');
  }
  if (!args.length) {
    const files = new Map();
    for (const key of Object.keys(pins)) {
      const source = key === notice
        ? join(root, 'licenses', `ruffle-${version}-THIRD-PARTY-NOTICES.md`)
        : join(dependency, key);
      files.set(key, await pin(source, key));
    }
    await mkdir(destination, { recursive: true });
    for (const [key, bytes] of files) {
      // Never overwrite output left outside the fresh Pages staging phase.
      await writeFile(join(destination, key), bytes, { flag: 'wx' });
    }
  }
  const emitted = (await readdir(destination)).sort();
  if (JSON.stringify(emitted) !== JSON.stringify(Object.keys(pins).sort())) {
    throw new Error(`Ruffle ${version} Pages file list did not match the verified package`);
  }
  for (const key of emitted) await pin(join(destination, key), key);
  console.log(`Ruffle ${version}: ${emitted.length} exact Pages runtime and licence files verified.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
