// Collects the license texts of every package that ends up in the app.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const WEB = ['react', 'react-dom', 'react-router', '@tanstack/react-query', 'hls.js', 'mpegts.js', '@fontsource-variable/archivo'];

const TV_LIBRARIES = `AndroidX Media3 (Apache-2.0)
Copyright The Android Open Source Project

AndroidX libraries (Apache-2.0)
Copyright The Android Open Source Project

Guava (Apache-2.0)
Copyright The Guava Authors

OkHttp and Okio (Apache-2.0)
Copyright Square, Inc.

Kotlin standard library (Apache-2.0)
Copyright JetBrains s.r.o. and Kotlin Programming Language contributors

`;

export function licenses(root = '.', app: 'server' | 'tv' = 'server'): string {
  const modules = join(root, 'node_modules');
  const read = (dir: string) => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const seen = new Map<string, string>();
  const visit = (name: string, from: string) => {
    // Nearest copy first, as Node resolves it.
    let dir = join(from, 'node_modules', name);
    if (!existsSync(dir)) dir = join(modules, name);
    if (!existsSync(dir)) return; // An optional dependency for another platform.
    const pkg = read(dir);
    const id = `${pkg.name} ${pkg.version}`;
    if (seen.has(id)) return;
    const files = readdirSync(dir).filter((f) => /^(licen[cs]e|notice|copying)/i.test(f) && !/\.js$/.test(f)).sort();
    const author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
    const body = files.map((f) => readFileSync(join(dir, f), 'utf8').trim()).join('\n\n')
      || `License: ${pkg.license ?? 'see the project page'}${author ? `\nCopyright ${author}` : ''}\n${pkg.homepage ?? ''}`.trim();
    seen.set(id, `${id} (${pkg.license ?? 'see below'})\n\n${body}`);
    for (const dep of Object.keys(pkg.dependencies ?? {})) visit(dep, dir);
  };
  for (const name of [...(app === 'tv' ? [] : [...Object.keys(read(root).dependencies), 'three']), ...WEB]) visit(name, root);
  const native = app === 'tv' ? TV_LIBRARIES + readFileSync(join(root, 'android/APACHE-2.0.txt'), 'utf8') + `\n\n${'-'.repeat(72)}\n\n` : '';
  return native + [...seen.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, text]) => text).join(`\n\n${'-'.repeat(72)}\n\n`) + '\n';
}
