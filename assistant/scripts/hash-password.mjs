// Reads a password from stdin and prints the value for ADMIN_PASSWORD_HASH.
import { hashPassword } from '../server/auth.mjs';
let input = '';
for await (const part of process.stdin) input += part;
const password = input.replace(/\r?\n$/, '');
if (!password) { console.error('No password given.'); process.exit(1); }
process.stdout.write(await hashPassword(password));
