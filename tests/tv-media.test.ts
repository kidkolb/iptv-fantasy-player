import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

// See dev/tv-media/render.ts: a plain video would take the TV's video chip, and shows nothing.
test('every clip for the TV is of the kind decoded in software', () => {
  const clips = [...readdirSync('web/src/tv/media').filter((f) => f.endsWith('.webm')).map((f) => `web/src/tv/media/${f}`), 'web/src/sky/intruder.webm'];
  assert.ok(clips.length > 4);
  const alpha = Buffer.from([0x53, 0xc0, 0x81, 0x01]); // Matroska's AlphaMode: 1.
  for (const f of clips) assert.ok(readFileSync(f).subarray(0, 4096).includes(alpha), f);
});
