/**
 * Generate the value for ADMIN_PASSWORD_HASH.
 *
 *   npx ts-node scripts/hash-password.ts 'my-strong-password'
 *
 * Prints a `pbkdf2$…` string — paste it into `.env` as ADMIN_PASSWORD_HASH.
 */
import { hashPassword } from '../src/infra/auth/password.util';

const plain = process.argv[2];
if (!plain) {
  console.error("Usage: ts-node scripts/hash-password.ts '<plaintext-password>'");
  process.exit(1);
}

hashPassword(plain)
  .then((hash) => {
    console.log(hash);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
