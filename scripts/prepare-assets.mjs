import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const assets = [
  {
    path: 'public/vendor/xlsx.full.min.js',
    url: 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
    sha256: 'cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41'
  },
  {
    path: 'public/logo_pbh_bhtrans.png',
    url: 'https://geapife.vercel.app/logo_pbh_bhtrans.png',
    sha256: '5f6986e6dadabcd9f6ddbfc9e105077a4d1b66ddf992598ac8dd2988e2d754d9'
  }
];

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

await Promise.all(assets.map(async ({ path, url, sha256 }) => {
  const existing = await readFile(path).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (existing && hash(existing) === sha256) return;
  const response = await fetch(url, { signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error('Falha ao baixar ' + path + ' (' + response.status + ').');
  const file = Buffer.from(await response.arrayBuffer());
  if (hash(file) !== sha256) throw new Error('Integridade inválida para ' + path + '.');
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, file);
}));
