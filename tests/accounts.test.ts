import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { demo, makeApp, mock, signedIn, withAccount } from './helpers.ts';

describe('accounts', () => {
  it('requires confirmation of authorisation and a login the provider accepts', async () => {
    const call = await signedIn(await makeApp());
    const unconfirmed = await call('POST', '/api/accounts', { ...demo(), authorised: false });
    assert.equal(unconfirmed.statusCode, 400);
    const wrong = await call('POST', '/api/accounts', { ...demo(), password: 'wrong' });
    assert.equal(wrong.json().error.code, 'provider_auth');
    assert.deepEqual((await call('GET', '/api/accounts')).json(), []);
  });

  it('keeps users apart', async () => {
    const app = await makeApp({ ALLOW_REGISTRATION: 'true' });
    const alice = await signedIn(app, 'alice');
    const bob = await signedIn(app, 'bob');
    const { id } = (await alice('POST', '/api/accounts', demo())).json();
    const { sources } = (await alice('GET', `/api/accounts/${id}/play/movie/1000?ext=mp4`)).json();
    for (const url of [`/api/accounts/${id}/live`, `/api/accounts/${id}/status`]) assert.equal((await bob('GET', url)).statusCode, 404);
    assert.equal((await bob('POST', `/api/accounts/${id}/live/hidden`, { target: 'items', hide: true, ids: ['1'] })).statusCode, 404);
    assert.equal((await bob('POST', `/api/accounts/${id}/live/favorites`, { id: '1', favorite: true })).statusCode, 404);
    assert.equal((await bob('DELETE', `/api/accounts/${id}`)).statusCode, 404);
    assert.equal((await bob('GET', sources[0].url)).statusCode, 410);
    assert.equal((await alice('GET', sources[0].url)).statusCode, 200);
  });

  it('will not send a saved login to a new server address', async () => {
    const { call, base } = await withAccount();
    const res = await call('PUT', base, { name: 'Demo', serverUrl: 'http://attacker.example' });
    assert.equal(res.statusCode, 400);
    assert.match(res.json().error.message, /again/);
    assert.equal((await call('PUT', base, { name: 'Renamed', serverUrl: mock.url })).statusCode, 200);
    assert.equal((await call('GET', '/api/accounts')).json()[0].name, 'Renamed');
  });

  it('refuses private addresses by default', async () => {
    const call = await signedIn(await makeApp({ ALLOW_PRIVATE_HOSTS: 'false' }));
    for (const serverUrl of [mock.url, mock.url.replace('127.0.0.1', 'localhost'), 'http://169.254.169.254', 'http://[::ffff:10.0.0.1]', 'http://2130706433']) {
      const res = await call('POST', '/api/accounts', { ...demo(), serverUrl });
      assert.equal(res.json().error.code, 'provider_blocked_address', serverUrl);
    }
  });
});
