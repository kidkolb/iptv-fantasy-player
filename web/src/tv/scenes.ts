// Stands in for web/src/sky/scenes.ts in the TV app. See clip.ts for why these have an alpha channel.
const urls = import.meta.glob<string>('./media/battle-*.webm', { eager: true, query: '?url', import: 'default' });
export const SCENES = Object.keys(urls).sort().map((k) => urls[k]!);
