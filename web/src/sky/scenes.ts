// The battle, filmed beforehand by dev/tv-media. The TV app has smaller copies: web/src/tv/scenes.ts.
const urls = import.meta.glob<string>('./battle/*.webm', { eager: true, query: '?url', import: 'default' });
export const SCENES = Object.keys(urls).sort().map((k) => urls[k]!);
