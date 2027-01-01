import { randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { isEmail } from 'class-validator';
import { DataSource } from 'typeorm';

async function main() {
  const [action, address, ...extra] = process.argv.slice(2);
  const email = address?.trim().toLowerCase();
  if (
    !['create', 'rotate', 'disable'].includes(action) ||
    !email ||
    email.length > 254 ||
    !isEmail(email) ||
    extra.length
  ) {
    console.error('Usage: pnpm moderator <create|rotate|disable> <email>');
    process.exitCode = 1;
    return;
  }
  const url = process.env.AUTH_DATABASE_URL;
  const rounds = Number(process.env.BCRYPT_SALT_ROUNDS ?? 12);
  if (!url || !Number.isInteger(rounds) || rounds < 10 || rounds > 15) {
    console.error('Check AUTH_DATABASE_URL and BCRYPT_SALT_ROUNDS.');
    process.exitCode = 1;
    return;
  }
  if (action !== 'disable' && !process.stdout.isTTY) {
    console.error('Use a private interactive terminal to receive the generated password.');
    process.exitCode = 1;
    return;
  }
  const db = new DataSource({ type: 'postgres', url, synchronize: false });
  await db.initialize();
  try {
    const password = action === 'disable' ? null : randomBytes(24).toString('base64url');
    const passwordHash = password ? await bcrypt.hash(password, rounds) : null;
    const changed = await db.transaction(async (tx) => {
      if (action === 'create') {
        await tx.query('INSERT INTO platform_moderators(id,email,password_hash) VALUES($1,$2,$3)', [
          randomUUID(),
          email,
          passwordHash,
        ]);
        return true;
      }
      const [actor] = await tx.query(
        'SELECT id FROM platform_moderators WHERE email=$1 FOR UPDATE',
        [email],
      );
      if (!actor) return false;
      if (action === 'rotate') {
        await tx.query('UPDATE platform_moderators SET active=true,password_hash=$2 WHERE id=$1', [
          actor.id,
          passwordHash,
        ]);
      } else {
        await tx.query('UPDATE platform_moderators SET active=false WHERE id=$1', [actor.id]);
      }
      await tx.query('DELETE FROM moderator_sessions WHERE moderator_id=$1', [actor.id]);
      return true;
    });
    if (!changed) {
      console.error('Moderator not found.');
      process.exitCode = 1;
      return;
    }
    if (password) console.log('Save this password now. It is shown once.\n' + password);
    else console.log('Moderator disabled. Sessions revoked.');
  } finally {
    await db.destroy();
  }
}

main().catch((error) => {
  console.error(
    error.code === '23505'
      ? 'Moderator already exists.'
      : 'Moderator update failed. Check the Auth database connection and migrations.',
  );
  process.exitCode = 1;
});
