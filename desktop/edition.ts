// Build-time values shared by the web and desktop bundles.
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
export const define = { 'process.env.APP_VERSION': JSON.stringify(version) };
