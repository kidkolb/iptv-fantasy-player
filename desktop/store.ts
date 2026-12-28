// Builds the Microsoft Store edition: npm run dist:store (on Windows).
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const run = (command: string) => execSync(command, { stdio: 'inherit', env: { ...process.env, STORE_EDITION: '1' } });
run('npm run desktop:build');
for (const dir of ['dist', 'dist-desktop']) {
  for (const f of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    if (/\.(js|cjs|css|html|txt)$/.test(f) && /espn/i.test(readFileSync(join(dir, f), 'utf8'))) throw new Error(`ESPN code left in ${dir}/${f}`);
  }
}
if (!process.argv.includes('--check')) run('npx electron-builder --win appx --x64 --config desktop/store-builder.cjs');
