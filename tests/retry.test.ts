import assert from 'node:assert/strict';
import { it } from 'node:test';
import { decide } from '../web/src/player/retry.ts';

const f = (code: string) => ({ code, message: '' });
const at = (attempt: number, source = 0, sourceCount = 2, wasStable = false) => ({ attempt, source, sourceCount, wasStable });

it('moves to the next source, waiting longer each time, then gives up', () => {
  assert.deepEqual(decide(f('provider_timeout'), at(1)), { action: 'retry', source: 1, delayMs: 1000, newLinks: false });
  assert.deepEqual(decide(f('provider_timeout'), at(2, 1)), { action: 'retry', source: 0, delayMs: 2000, newLinks: false });
  assert.deepEqual(decide(f('provider_timeout'), at(3)), { action: 'give-up' });
});

it('returns to a source that was working', () => {
  assert.partialDeepStrictEqual(decide(f('network'), at(1, 1, 2, true)), { source: 1 });
});

it('does not repeat permanent failures, but tries an alternative source', () => {
  assert.partialDeepStrictEqual(decide(f('provider_not_found'), at(1)), { source: 1, delayMs: 0 });
  assert.deepEqual(decide(f('provider_not_found'), at(2, 1)), { action: 'give-up' });
  assert.deepEqual(decide(f('unsupported'), at(1, 0, 1)), { action: 'give-up' });
});

it('asks for new links when the old ones expired', () => {
  assert.partialDeepStrictEqual(decide(f('link_expired'), at(1)), { newLinks: true });
});
