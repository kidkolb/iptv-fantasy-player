// Filled in at build time. The Microsoft Store edition leaves out everything that uses ESPN, whose
// owner's terms do not allow automated access to be offered to the public without permission.
export const STORE = process.env.STORE_EDITION === '1';
export const APP_NAME = process.env.APP_NAME || 'IPTV Player';
export const APP_VERSION = process.env.APP_VERSION || '';
/** The desktop shell opens the notices that ship next to the program when asked for this address. */
export const NOTICES_URL = 'app://notices';
