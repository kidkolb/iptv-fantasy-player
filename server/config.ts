export interface Config {
  appSecret: string;
  host: string;
  port: number;
  /** Directory for the SQLite file, or ":memory:" in tests. */
  dataDir: string;
  cookieSecure: boolean;
  allowRegistration: boolean;
  allowPrivateHosts: boolean;
  /** Comma-separated proxy addresses, CIDR ranges, or the names loopback / uniquelocal. */
  trustProxy: string | false;
  sessionDays: number;
  upstreamTimeoutMs: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const bool = (name: string, fallback: boolean) => {
    const v = env[name];
    if (v === undefined || v === '') return fallback;
    if (v === 'true') return true;
    if (v === 'false') return false;
    throw new Error(`${name} must be "true" or "false"`);
  };
  const int = (name: string, fallback: number, min: number, max: number) => {
    const v = env[name];
    if (v === undefined || v === '') return fallback;
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) {
      throw new Error(`${name} must be a whole number from ${min} to ${max}`);
    }
    return n;
  };

  const appSecret = env.APP_SECRET ?? '';
  if (appSecret.length < 32) {
    throw new Error('APP_SECRET must be at least 32 characters. Generate one with: openssl rand -base64 48');
  }
  return {
    appSecret,
    host: env.HOST || '127.0.0.1',
    port: int('PORT', 3000, 0, 65535),
    dataDir: env.DATA_DIR || './data',
    cookieSecure: bool('COOKIE_SECURE', true),
    allowRegistration: bool('ALLOW_REGISTRATION', false),
    allowPrivateHosts: bool('ALLOW_PRIVATE_HOSTS', false),
    trustProxy: env.TRUST_PROXY?.trim() || false,
    sessionDays: int('SESSION_DAYS', 14, 1, 365),
    upstreamTimeoutMs: int('UPSTREAM_TIMEOUT_MS', 15_000, 1_000, 120_000),
  };
}
