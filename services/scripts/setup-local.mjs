import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { chmodSync, renameSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
const template = readFileSync(path.join(root, '.env.example'), 'utf8');
const defaults = parseEnv(template);
const updating = existsSync(envPath);
const original = updating ? readFileSync(envPath, 'utf8') : '';
const current = parseEnv(original);
if (updating) chmodSync(envPath, 0o600);

const missing = (key) => !Object.hasOwn(current, key);
const placeholder = (key) =>
  defaults[key]?.includes('replace-with-generated-') && current[key] === defaults[key];
const needsValue = (key) => missing(key) || placeholder(key);
const settings = { ...defaults, ...current };

// A partially configured installation may already have one half of a password/URL pair.
function completeConnection(passwordKey, urlKey) {
  if (needsValue(passwordKey)) {
    if (needsValue(urlKey)) settings[passwordKey] = randomBytes(24).toString('hex');
    else {
      try {
        const { password } = new URL(current[urlKey]);
        settings[passwordKey] = decodeURIComponent(password);
      } catch {
        throw new Error('Check the connection string in ' + urlKey);
      }
      if (!/^[A-Za-z0-9._~-]+$/.test(settings[passwordKey])) {
        throw new Error('Set ' + passwordKey + ' explicitly for your existing connection');
      }
    }
  }
  if (needsValue(urlKey)) {
    if (!settings[passwordKey]) throw new Error('Missing password in ' + passwordKey);
    settings[urlKey] = defaults[urlKey].replace(
      /replace-with-generated-[a-z-]+/,
      encodeURIComponent(settings[passwordKey]),
    );
  }
}

for (const key of Object.keys(defaults)) {
  if (key.endsWith('_DB_PASSWORD')) {
    completeConnection(key, key.replace(/_DB_PASSWORD$/, '_DATABASE_URL'));
  } else if (key.endsWith('_RPC_SECRET') && needsValue(key)) {
    settings[key] = randomBytes(32).toString('hex');
  }
}
completeConnection('REDIS_PASSWORD', 'REDIS_URI');

const shortSession = !missing('SESSION_SECRET') && current.SESSION_SECRET.length < 32;
if (shortSession && settings.NODE_ENV !== 'development')
  throw new Error('Configure a valid SESSION_SECRET before updating this environment');
if (shortSession || needsValue('SESSION_SECRET')) {
  settings.SESSION_SECRET = randomBytes(32).toString('hex');
}

let output = updating ? original : template;
const additions = [];
let replaced = false;
for (const key of Object.keys(defaults)) {
  if (updating && missing(key)) {
    additions.push(key + '=' + settings[key]);
  } else if (
    placeholder(key) ||
    (shortSession && key === 'SESSION_SECRET') ||
    (!updating && settings[key] !== defaults[key])
  ) {
    const line = new RegExp('^[ \\t]*(?:export[ \\t]+)?' + key + '[ \\t]*=.*$', 'gm');
    if (output.match(line)?.length !== 1) throw new Error('Check the assignment for ' + key);
    output = output.replace(line, () => key + '=' + settings[key]);
    replaced = updating;
  }
}
if (additions.length) output += '\n# Backend integration settings\n' + additions.join('\n') + '\n';

const parsed = parseEnv(output);
for (const [key, value] of Object.entries(settings)) {
  if (value !== parsed[key] || (key in defaults && parsed[key].includes('replace-with-generated-')))
    throw new Error('Could not safely prepare ' + key);
}
if (!updating) {
  writeFileSync(envPath, output, { flag: 'wx', mode: 0o600 });
} else if (original !== output) {
  if (replaced) {
    const backup = path.join(secretsPath, 'env-before-upgrade-' + Date.now());
    writeFileSync(backup, original, { flag: 'wx', mode: 0o600 });
    console.log('Previous settings saved to ' + path.relative(root, backup));
  }
  const temporary = path.join(secretsPath, 'env-' + randomBytes(8).toString('hex'));
  writeFileSync(temporary, output, { flag: 'wx', mode: 0o600 });
  renameSync(temporary, envPath);
}
if (shortSession) console.log('Replaced a short development session secret. Sign in again.');
console.log('Local environment and keys are ready.');
