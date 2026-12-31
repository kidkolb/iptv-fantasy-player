import { playable } from '../sky/clip.ts';

// Short films made beforehand by dev/tv-media, played by the browser itself. They have an alpha channel, so they
// can lie over the page or over live video, and so that the TV's own video decoder is left alone.
const urls = import.meta.glob<string>(['./media/*.webm', '!./media/battle-*.webm'], { eager: true, query: '?url', import: 'default' });

export const clip = (name: string, seeThrough: boolean) => playable(urls[`./media/${name}.webm`]!, seeThrough);
