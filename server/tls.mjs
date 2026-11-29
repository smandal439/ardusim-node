import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

function derLen(len) {
  if (len < 0x80) return Buffer.from([len]);
  if (len < 0x100) return Buffer.from([0x81, len]);
  return Buffer.from([0x82, (len >> 8) & 0xff, len & 0xff]);
}

function derSeq(...bufs) {
  const body = Buffer.concat(bufs);
  return Buffer.concat([Buffer.from([0x30]), derLen(body.length), body]);
}

function derInt(buf) {
  if (!buf.length) buf = Buffer.from([0]);
  if (buf[0] & 0x80) buf = Buffer.concat([Buffer.from([0]), buf]);
  return Buffer.concat([Buffer.from([0x02]), derLen(buf.length), buf]);
}

function derBitStr(buf) {
  return Buffer.concat([Buffer.from([0x03]), derLen(buf.length + 1), Buffer.from([0]), buf]);
}

function derOid(oidStr) {
  const parts = oidStr.split('.').map(Number);
  const enc = [parts[0] * 40 + parts[1]];
  for (let i = 2; i < parts.length; i++) {
    let v = parts[i];
    if (v < 0x80) {
      enc.push(v);
    } else {
      const t = [];
      while (v > 0) {
        t.unshift(v & 0x7f);
        v >>>= 7;
      }
      for (let j = 0; j < t.length - 1; j++) enc.push(t[j] | 0x80);
      enc.push(t[t.length - 1]);
    }
  }
  return Buffer.concat([Buffer.from([0x06]), derLen(enc.length), Buffer.from(enc)]);
}

function derUtf8(str) {
  const b = Buffer.from(str, 'utf8');
  return Buffer.concat([Buffer.from([0x0c]), derLen(b.length), b]);
}

function derExplicit(tag, buf) {
  return Buffer.concat([Buffer.from([0xa0 | tag]), derLen(buf.length), buf]);
}

function derNull() {
  return Buffer.from([0x05, 0x00]);
}

function derUTCTime(d) {
  const s = [
    String(d.getUTCFullYear()).slice(-2),
    String(d.getUTCMonth() + 1).padStart(2, '0'),
    String(d.getUTCDate()).padStart(2, '0'),
    String(d.getUTCHours()).padStart(2, '0'),
    String(d.getUTCMinutes()).padStart(2, '0'),
    String(d.getUTCSeconds()).padStart(2, '0'),
  ].join('') + 'Z';
  const b = Buffer.from(s, 'ascii');
  return Buffer.concat([Buffer.from([0x17]), derLen(b.length), b]);
}

/**
 * Load or generate a self-signed TLS certificate for LAN HTTPS (mobile remote).
 */
export function ensureTLSCert(certFile, keyFile) {
  try {
    if (fs.existsSync(certFile) && fs.existsSync(keyFile)) {
      return {
        cert: fs.readFileSync(certFile, 'ascii'),
        key: fs.readFileSync(keyFile, 'ascii'),
      };
    }
  } catch {
    // Regenerate below
  }

  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'der' },
  });

  const serial = crypto.randomBytes(16);
  const now = new Date();
  const expiry = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);

  const name = derSeq(derSeq(derOid('2.5.4.3'), derUtf8('ArduSim')));
  const validity = derSeq(derUTCTime(now), derUTCTime(expiry));

  const sanList = [
    Buffer.concat([Buffer.from([0x82]), derLen(9), Buffer.from('localhost')]),
    Buffer.concat([Buffer.from([0x87]), derLen(4), Buffer.from([127, 0, 0, 1])]),
  ];
  try {
    const nets = os.networkInterfaces();
    for (const iface of Object.keys(nets)) {
      for (const net of nets[iface]) {
        if (net.family === 'IPv4' && !net.internal) {
          const octets = net.address.split('.').map(Number);
          if (octets.length === 4) {
            sanList.push(Buffer.concat([Buffer.from([0x87]), derLen(4), Buffer.from(octets)]));
          }
        }
      }
    }
  } catch {
    // Ignore interface scan failures
  }

  const totalSanLen = sanList.reduce((sum, b) => sum + b.length, 0);
  const generalNames = Buffer.concat([Buffer.from([0x30]), derLen(totalSanLen), ...sanList]);
  const sanExtValue = Buffer.concat([Buffer.from([0x04]), derLen(generalNames.length), generalNames]);
  const sanExt = derSeq(derOid('2.5.29.17'), sanExtValue);

  const tbsCert = derSeq(
    derExplicit(0, derInt(Buffer.from([2]))),
    derInt(serial),
    derSeq(derOid('1.2.840.113549.1.1.11'), derNull()),
    name,
    validity,
    name,
    publicKey,
    derExplicit(3, sanExt),
  );

  const sig = crypto.createSign('SHA256');
  sig.update(tbsCert);
  const signature = sig.sign({ key: privateKey, format: 'der', type: 'pkcs8' });

  const certDer = derSeq(
    tbsCert,
    derSeq(derOid('1.2.840.113549.1.1.11'), derNull()),
    derBitStr(signature),
  );

  const toPem = (der, label) =>
    `-----BEGIN ${label}-----\n` +
    der.toString('base64').match(/.{1,64}/g).join('\n') +
    `\n-----END ${label}-----\n`;

  const certPem = toPem(certDer, 'CERTIFICATE');
  const keyPem = toPem(privateKey, 'PRIVATE KEY');

  fs.mkdirSync(path.dirname(certFile), { recursive: true });
  fs.writeFileSync(certFile, certPem);
  fs.writeFileSync(keyFile, keyPem);
  return { cert: certPem, key: keyPem };
}
