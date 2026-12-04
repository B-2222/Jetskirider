// Make the check value and public key for a new admin code (src/world.js).
// Prints the two lines to paste over UNLOCK and PUB; never prints the code.
// After changing the code, reseal the panel with tools/seal-admin.mjs too.
//
//   ADMIN_CODE=... node tools/admin-keys.mjs
import { createECDH } from 'node:crypto';
import { stretch, UNLOCK_SALT, KEY_SALT } from '../src/world.js';

const code = String(process.env.ADMIN_CODE || '').trim();
if (code.length < 12) {
  console.error('ADMIN_CODE missing or too short (12 characters at least).');
  process.exit(1);
}
const hex = (u) => Buffer.from(u).toString('hex');
const b64u = (u) => Buffer.from(u).toString('base64url');
const check = hex(await stretch(code, UNLOCK_SALT));
const d = await stretch(code, KEY_SALT);
const ec = createECDH('prime256v1');
ec.setPrivateKey(Buffer.from(d)); // (throws in the 1 in 4 billion case the number is too big)
const pub = ec.getPublicKey(); // 04 | x | y
console.log(`const UNLOCK = '${check}';`);
console.log(`const PUB = { kty: 'EC', crv: 'P-256', x: '${b64u(pub.subarray(1, 33))}', y: '${b64u(pub.subarray(33, 65))}' };`);
