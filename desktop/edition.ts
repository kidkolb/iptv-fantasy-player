// Build-time values shared by the web and desktop bundles.
import { readFileSync } from 'node:fs';

const read = (file: string) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const store = process.env.STORE_EDITION === '1';

export const define = {
  'process.env.STORE_EDITION': JSON.stringify(store ? '1' : ''),
  'process.env.APP_NAME': JSON.stringify(store ? read('./store.json').name : 'IPTV Player'),
  'process.env.APP_VERSION': JSON.stringify(read('../package.json').version),
};
