import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(root, '.env');
const secretsPath = path.join(root, '.secrets');
mkdirSync(secretsPath, { recursive: true, mode: 0o700 });
const privatePath = path.join(secretsPath, 'jwt-private.pem');
const publicPath = path.join(secretsPath, 'jwt-public.pem');
if (existsSync(privatePath) !== existsSync(publicPath)) {
  throw new Error('Incomplete JWT key pair; restore the missing file before continuing');
}
if (!existsSync(privatePath)) {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  writeFileSync(privatePath, privateKey, { flag: 'wx', mode: 0o600 });
  writeFileSync(publicPath, publicKey, { flag: 'wx', mode: 0o644 });
}
const supportRpcKeys = [
  'REPORTING_RPC_SECRET',
  'REPORTING_INVENTORY_RPC_SECRET',
  'REPORTING_SETTLEMENTS_RPC_SECRET',
  'REPORTING_DOCUMENTS_RPC_SECRET',
  'DOCUMENTS_RPC_SECRET',
  'NOTIFICATIONS_RPC_SECRET',
  'DOCUMENTS_COMMERCE_RPC_SECRET',
  'COMMERCE_NOTIFICATIONS_RPC_SECRET',
  'DOCUMENTS_NOTIFICATIONS_RPC_SECRET',
  'TRACKING_NOTIFICATIONS_RPC_SECRET',
  'NOTIFICATIONS_REGISTRY_RPC_SECRET',
  'NOTIFICATIONS_TRACKING_RPC_SECRET',
  'NOTIFICATIONS_INVENTORY_RPC_SECRET',
];
if (!existsSync(envPath)) {
  const secret = () => randomBytes(24).toString('hex');
  let env = readFileSync(path.join(root, '.env.example'), 'utf8');
  for (const name of [
    'auth',
    'registry',
    'inventory',
    'commerce',
    'settlements',
    'logistics',
    'tracking',
    'documents',
    'notifications',
  ]) {
    const password = secret();
    env = env.replace(
      `${name.toUpperCase()}_DB_PASSWORD=replace-with-generated-secret`,
      `${name.toUpperCase()}_DB_PASSWORD=${password}`,
    );
    env = env.replace(
      `postgresql://retcon_${name}:replace-with-generated-secret`,
      `postgresql://retcon_${name}:${password}`,
    );
  }
  env = env.replaceAll('replace-with-generated-redis-password', secret());
  env = env.replace('replace-with-generated-session-secret', secret());
  env = env.replace('replace-with-generated-workspace-secret', randomBytes(32).toString('hex'));
  env = env.replace('replace-with-generated-registry-secret', randomBytes(32).toString('hex'));
  env = env.replace('replace-with-generated-inventory-secret', randomBytes(32).toString('hex'));
  env = env.replace(
    'replace-with-generated-inventory-registry-secret',
    randomBytes(32).toString('hex'),
  );
  env = env.replace('replace-with-generated-commerce-secret', randomBytes(32).toString('hex'));
  env = env.replace(
    'replace-with-generated-commerce-registry-secret',
    randomBytes(32).toString('hex'),
  );
  env = env.replace(
    'replace-with-generated-commerce-inventory-secret',
    randomBytes(32).toString('hex'),
  );
  env = env.replace('replace-with-generated-settlements-secret', randomBytes(32).toString('hex'));
  env = env.replace(
    'replace-with-generated-settlements-commerce-secret',
    randomBytes(32).toString('hex'),
  );
  env = env.replace(
    'replace-with-generated-settlements-inventory-secret',
    randomBytes(32).toString('hex'),
  );
  env = env.replace('replace-with-generated-logistics-secret', randomBytes(32).toString('hex'));
  env = env.replace(
    'replace-with-generated-logistics-commerce-secret',
    randomBytes(32).toString('hex'),
  );
  env = env.replace(
    'replace-with-generated-logistics-auth-secret',
    randomBytes(32).toString('hex'),
  );
  env = env.replace('replace-with-generated-tracking-secret', randomBytes(32).toString('hex'));
  env = env.replace(
    'replace-with-generated-tracking-logistics-secret',
    randomBytes(32).toString('hex'),
  );
  for (const name of supportRpcKeys) {
    const marker =
      'replace-with-generated-' +
      name
        .replace(/_RPC_SECRET$/, '')
        .toLowerCase()
        .replaceAll('_', '-') +
      '-secret';
    env = env.replace(marker, randomBytes(32).toString('hex'));
  }
  writeFileSync(envPath, env, { flag: 'wx', mode: 0o600 });
}

const existing = parseEnv(readFileSync(envPath, 'utf8'));
const defaults = parseEnv(readFileSync(path.join(root, '.env.example'), 'utf8'));
const redisPassword = existing.REDIS_PASSWORD ?? randomBytes(24).toString('hex');
const registryPassword = existing.REGISTRY_DB_PASSWORD ?? randomBytes(24).toString('hex');
const inventoryPassword = existing.INVENTORY_DB_PASSWORD ?? randomBytes(24).toString('hex');
const commercePassword = existing.COMMERCE_DB_PASSWORD ?? randomBytes(24).toString('hex');
const settlementsPassword = existing.SETTLEMENTS_DB_PASSWORD ?? randomBytes(24).toString('hex');
const logisticsPassword = existing.LOGISTICS_DB_PASSWORD ?? randomBytes(24).toString('hex');
const trackingPassword = existing.TRACKING_DB_PASSWORD ?? randomBytes(24).toString('hex');
const additions = {
  ...Object.fromEntries(supportRpcKeys.map((key) => [key, randomBytes(32).toString('hex')])),
  ...Object.fromEntries(
    [
      'REPORTING_GRPC_BIND',
      'REPORTING_INVENTORY_GRPC_TARGET',
      'REPORTING_SETTLEMENTS_GRPC_TARGET',
      'REPORTING_DOCUMENTS_GRPC_TARGET',
      'DOCUMENTS_GRPC_BIND',
      'NOTIFICATIONS_GRPC_BIND',
      'DOCUMENTS_COMMERCE_GRPC_TARGET',
      'NOTICES_GRPC_TARGET',
      'NOTIFICATIONS_REGISTRY_GRPC_TARGET',
      'NOTIFICATIONS_TRACKING_GRPC_TARGET',
      'NOTIFICATIONS_INVENTORY_GRPC_TARGET',
    ].map((key) => [key, defaults[key]]),
  ),
  ...Object.fromEntries(
    ['DOCUMENTS', 'NOTIFICATIONS'].flatMap((name) => {
      const key = name + '_DB_PASSWORD';
      const url = name + '_DATABASE_URL';
      const password = existing[key] ?? randomBytes(24).toString('hex');
      return [
        [key, password],
        [url, defaults[url].replace('replace-with-generated-secret', encodeURIComponent(password))],
      ];
    }),
  ),

  INVENTORY_DB_PASSWORD: inventoryPassword,
  INVENTORY_DATABASE_URL: defaults.INVENTORY_DATABASE_URL.replace(
    'replace-with-generated-secret',
    encodeURIComponent(inventoryPassword),
  ),
  INVENTORY_GRPC_BIND: defaults.INVENTORY_GRPC_BIND,
  INVENTORY_REGISTRY_GRPC_TARGET: defaults.INVENTORY_REGISTRY_GRPC_TARGET,
  INVENTORY_RPC_SECRET: randomBytes(32).toString('hex'),
  INVENTORY_REGISTRY_RPC_SECRET: randomBytes(32).toString('hex'),
  COMMERCE_DB_PASSWORD: commercePassword,
  COMMERCE_DATABASE_URL: defaults.COMMERCE_DATABASE_URL.replace(
    'replace-with-generated-secret',
    encodeURIComponent(commercePassword),
  ),
  COMMERCE_GRPC_BIND: defaults.COMMERCE_GRPC_BIND,
  COMMERCE_REGISTRY_GRPC_TARGET: defaults.COMMERCE_REGISTRY_GRPC_TARGET,
  COMMERCE_RPC_SECRET: randomBytes(32).toString('hex'),
  COMMERCE_REGISTRY_RPC_SECRET: randomBytes(32).toString('hex'),
  COMMERCE_INVENTORY_GRPC_TARGET: defaults.COMMERCE_INVENTORY_GRPC_TARGET,
  COMMERCE_INVENTORY_RPC_SECRET: randomBytes(32).toString('hex'),
  SETTLEMENTS_DB_PASSWORD: settlementsPassword,
  SETTLEMENTS_DATABASE_URL: defaults.SETTLEMENTS_DATABASE_URL.replace(
    'replace-with-generated-secret',
    encodeURIComponent(settlementsPassword),
  ),
  SETTLEMENTS_GRPC_BIND: defaults.SETTLEMENTS_GRPC_BIND,
  SETTLEMENTS_COMMERCE_GRPC_TARGET: defaults.SETTLEMENTS_COMMERCE_GRPC_TARGET,
  SETTLEMENTS_RPC_SECRET: randomBytes(32).toString('hex'),
  SETTLEMENTS_COMMERCE_RPC_SECRET: randomBytes(32).toString('hex'),
  SETTLEMENTS_INVENTORY_GRPC_TARGET: defaults.SETTLEMENTS_INVENTORY_GRPC_TARGET,
  SETTLEMENTS_INVENTORY_RPC_SECRET: randomBytes(32).toString('hex'),
  LOGISTICS_DB_PASSWORD: logisticsPassword,
  LOGISTICS_DATABASE_URL: defaults.LOGISTICS_DATABASE_URL.replace(
    'replace-with-generated-secret',
    encodeURIComponent(logisticsPassword),
  ),
  LOGISTICS_GRPC_BIND: defaults.LOGISTICS_GRPC_BIND,
  LOGISTICS_COMMERCE_GRPC_TARGET: defaults.LOGISTICS_COMMERCE_GRPC_TARGET,
  LOGISTICS_RPC_SECRET: randomBytes(32).toString('hex'),
  LOGISTICS_COMMERCE_RPC_SECRET: randomBytes(32).toString('hex'),
  LOGISTICS_AUTH_GRPC_TARGET: defaults.LOGISTICS_AUTH_GRPC_TARGET,
  LOGISTICS_AUTH_RPC_SECRET: randomBytes(32).toString('hex'),
  TRACKING_DB_PASSWORD: trackingPassword,
  TRACKING_DATABASE_URL: defaults.TRACKING_DATABASE_URL.replace(
    'replace-with-generated-secret',
    encodeURIComponent(trackingPassword),
  ),
  TRACKING_GRPC_BIND: defaults.TRACKING_GRPC_BIND,
  TRACKING_LOGISTICS_GRPC_TARGET: defaults.TRACKING_LOGISTICS_GRPC_TARGET,
  TRACKING_RPC_SECRET: randomBytes(32).toString('hex'),
  TRACKING_LOGISTICS_RPC_SECRET: randomBytes(32).toString('hex'),
  ...Object.fromEntries(
    Object.entries(defaults).filter(
      ([key]) =>
        ['REDIS_', 'SESSION_', 'MAIL_', 'GOOGLE_', 'BFF_'].some((prefix) =>
          key.startsWith(prefix),
        ) ||
        [
          'TRACKING_STALE_SECONDS',
          'TRACKING_SHARE_MINUTES',
          'TRACKING_RETENTION_DAYS',
          'AUTH_REQUIRE_EMAIL_VERIFICATION',
          'AUTH_FRONTEND_URL',
          'AUTH_PUBLIC_URL',
          'AUTH_GRPC_BIND',
        ].includes(key),
    ),
  ),
  REGISTRY_DB_PASSWORD: registryPassword,
  REGISTRY_DATABASE_URL: defaults.REGISTRY_DATABASE_URL.replace(
    'replace-with-generated-secret',
    encodeURIComponent(registryPassword),
  ),
  REGISTRY_GRPC_BIND: defaults.REGISTRY_GRPC_BIND,
  REGISTRY_RPC_SECRET: randomBytes(32).toString('hex'),
  REDIS_PASSWORD: redisPassword,
  REDIS_URI: `redis://:${encodeURIComponent(redisPassword)}@localhost:6379/0`,
  SESSION_SECRET: randomBytes(24).toString('hex'),
  WORKSPACE_RPC_SECRET: randomBytes(32).toString('hex'),
};
const missing = Object.entries(additions).filter(([key]) => !Object.hasOwn(existing, key));
if (missing.length) {
  appendFileSync(
    envPath,
    '\n# Backend integration settings\n' +
      missing.map(([key, value]) => `${key}=${value}`).join('\n') +
      '\n',
  );
}
console.log(
  'Local environment and keys are ready. Missing backend integration settings were added; existing values were preserved.',
);
