// Seal the admin panel (private/admin.js, never committed) into src/sealed.js,
// or open src/sealed.js back up into private/admin.js to work on it.
// Needs the admin code in the ADMIN_CODE environment variable.
//
//   ADMIN_CODE=... node tools/seal-admin.mjs seal
//   ADMIN_CODE=... node tools/seal-admin.mjs open
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unlock } from '../src/world.js';
import { sealKey, unseal } from '../src/admin-gate.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const code = process.env.ADMIN_CODE || '';
const mode = process.argv[2];
if (!(await unlock(code))) {
  console.error('ADMIN_CODE is not the admin code.');
  process.exit(1);
}
const plain = join(root, 'private', 'admin.js');
const out = join(root, 'src', 'sealed.js');
if (mode === 'seal') {
  const src = readFileSync(plain);
  const key = await sealKey(code, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, src));
  const all = new Uint8Array(12 + ct.length);
  all.set(iv);
  all.set(ct, 12);
  const b64 = Buffer.from(all).toString('base64');
  const lines = b64.match(/.{1,100}/g);
  writeFileSync(out, "// Sealed (encrypted). Only the admin code opens it. See tools/seal-admin.mjs.\nexport const SEALED =\n  '" + lines.join("' +\n  '") + "';\n");
  // check it opens again
  const back = await unseal(await sealKey(code), (await import(out + '?t=' + Date.now())).SEALED);
  if (back !== src.toString()) throw new Error('sealed file does not open back up');
  console.log('sealed', src.length, 'bytes into src/sealed.js');
} else if (mode === 'open') {
  const { SEALED } = await import(out);
  mkdirSync(dirname(plain), { recursive: true });
  writeFileSync(plain, await unseal(await sealKey(code), SEALED));
  console.log('opened into private/admin.js');
} else {
  console.error('usage: node tools/seal-admin.mjs seal|open');
  process.exit(1);
}
