import {
  createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync,
  randomBytes, scrypt, timingSafeEqual,
} from 'node:crypto';

// ---- Passwords (one-way) ----
// N=2^16, r=8, p=2 is one of OWASP's recommended scrypt settings (about 64 MB per hash).
const SCRYPT = { N: 2 ** 16, r: 8, p: 2 };

function derive(password: string, salt: Buffer, params: typeof SCRYPT): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password.normalize('NFKC'), salt, 32, { ...params, maxmem: 256 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key)));
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return encode(salt, await derive(password, salt, SCRYPT));
}

const encode = (salt: Buffer, key: Buffer) =>
  ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$');

/** A hash of no known password that costs as much to check as a real one. */
export const unmatchableHash = () => encode(randomBytes(16), randomBytes(32));

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, N, r, p, salt, key] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !key) return false;
  const actual = await derive(password, Buffer.from(salt, 'base64'), { N: Number(N), r: Number(r), p: Number(p) });
  const expected = Buffer.from(key, 'base64');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// ---- Session tokens ----
export const newSessionToken = () => randomBytes(32).toString('base64url');
/** Only this hash is stored, so a leaked database does not contain usable sessions. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

// ---- Authenticated encryption (AES-256-GCM) ----
/**
 * `context` is bound to the ciphertext as additional data: a value sealed for one user or
 * account cannot be opened as another's.
 */
export class Sealer {
  #key: Buffer;
  #ivKey: Buffer;

  constructor(appSecret: string, purpose: string) {
    const sub = (info: string) => Buffer.from(hkdfSync('sha256', appSecret, 'iptv-player', info, 32));
    this.#key = sub(purpose);
    this.#ivKey = sub(`${purpose}:iv`);
  }

  /**
   * `stable` derives the IV from the content, so equal input gives an equal token. Media links
   * need that for the browser to cache images; it reveals only that two tokens are equal.
   */
  seal(plain: string, context: string, stable = false): string {
    const iv = stable
      ? createHmac('sha256', this.#ivKey).update(JSON.stringify([context, plain])).digest().subarray(0, 12)
      : randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.#key, iv);
    cipher.setAAD(Buffer.from(context));
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
  }

  /** Returns null when the token is malformed, altered, or sealed for another context or key. */
  open(token: string, context: string): string | null {
    try {
      const raw = Buffer.from(token, 'base64url');
      if (raw.length < 28) return null;
      const decipher = createDecipheriv('aes-256-gcm', this.#key, raw.subarray(0, 12), { authTagLength: 16 });
      decipher.setAAD(Buffer.from(context));
      decipher.setAuthTag(raw.subarray(12, 28));
      return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    } catch {
      return null;
    }
  }
}
