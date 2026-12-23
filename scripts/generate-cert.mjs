import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const CERTS_DIR = path.join(ROOT_DIR, 'certs');
const KEY_PATH = path.join(CERTS_DIR, 'key.pem');
const CERT_PATH = path.join(CERTS_DIR, 'cert.pem');
const OPENSSL_CFG_PATH = path.join(CERTS_DIR, 'openssl.cnf');

function findOpenSsl() {
  const candidates = [
    'C:\\Program Files\\Git\\mingw64\\bin\\openssl.exe',
    'C:\\Program Files (x86)\\Git\\mingw64\\bin\\openssl.exe',
    'openssl',
    'C:\\Program Files\\Git\\usr\\bin\\openssl.exe',
    'C:\\Program Files (x86)\\Git\\usr\\bin\\openssl.exe',
  ];

  for (const bin of candidates) {
    try {
      execFileSync(bin, ['version'], { stdio: 'ignore' });
      return bin;
    } catch {
      // try next candidate
    }
  }
  return null;
}

function getLocalLanIps() {
  const ips = new Set();
  const interfaces = os.networkInterfaces();
  for (const list of Object.values(interfaces)) {
    if (!list) continue;
    for (const addr of list) {
      if (addr.family === 'IPv4' && !addr.internal) {
        ips.add(addr.address);
      }
    }
  }
  return [...ips];
}

const openssl = findOpenSsl();
if (!openssl) {
  console.error(
    'OpenSSL was not found. Install OpenSSL or Git for Windows, then run "npm run cert" again.'
  );
  process.exit(1);
}

fs.mkdirSync(CERTS_DIR, { recursive: true });

const lanIps = getLocalLanIps();
const altNames = ['DNS.1 = localhost', 'IP.1 = 127.0.0.1'];
lanIps.forEach((ip, idx) => {
  altNames.push(`IP.${idx + 2} = ${ip}`);
});

const opensslConfig = `[req]
default_bits = 2048
prompt = no
default_md = sha256
distinguished_name = dn
x509_extensions = v3_req

[dn]
CN = Silent Emergency Communication (Local)

[v3_req]
subjectAltName = @alt_names
basicConstraints = CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth

[alt_names]
${altNames.join('\n')}
`;

fs.writeFileSync(OPENSSL_CFG_PATH, opensslConfig, 'utf8');

execFileSync(
  openssl,
  [
    'req',
    '-x509',
    '-nodes',
    '-days',
    '365',
    '-newkey',
    'rsa:2048',
    '-keyout',
    KEY_PATH,
    '-out',
    CERT_PATH,
    '-config',
    OPENSSL_CFG_PATH,
  ],
  { stdio: 'inherit' }
);

fs.rmSync(OPENSSL_CFG_PATH, { force: true });

console.log('\nLocal HTTPS certificate generated:');
console.log(`  Key:  ${KEY_PATH}`);
console.log(`  Cert: ${CERT_PATH}`);
console.log('Covered hosts: localhost, 127.0.0.1' + (lanIps.length ? `, ${lanIps.join(', ')}` : ''));
console.log('\nNote: Your browser will show a one-time self-signed warning — click Advanced -> Proceed to open HTTPS and enable geolocation.');
