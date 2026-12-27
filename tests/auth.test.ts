import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { client, makeApp, PASSWORD, signedIn } from './helpers.ts';

describe('sign-in', () => {
  it('lets the first user register, then closes registration', async () => {
    const app = await makeApp();
    await signedIn(app);
    const res = await client(app)('POST', '/api/register', { username: 'mallory', password: PASSWORD });
    assert.equal(res.statusCode, 403);
  });

  it('sets a hardened cookie, and logout ends the session on the server', async () => {
    const app = await makeApp();
    const res = await client(app)('POST', '/api/register', { username: 'alice', password: PASSWORD });
    const cookie = String(res.headers['set-cookie']);
    for (const flag of ['__Host-session=', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert.ok(cookie.includes(flag), flag);

    const headers = { cookie: cookie.split(';')[0]!, 'x-requested-with': 'iptv-player' };
    assert.equal((await app.inject({ url: '/api/accounts', headers })).statusCode, 200);
    await app.inject({ method: 'POST', url: '/api/logout', headers });
    assert.equal((await app.inject({ url: '/api/accounts', headers })).statusCode, 401);
  });

  it('gives the same answer for a wrong password and an unknown user, and limits attempts', async () => {
    const app = await makeApp();
    await signedIn(app);
    const call = client(app);
    const a = await call('POST', '/api/login', { username: 'alice', password: 'nope' });
    const b = await call('POST', '/api/login', { username: 'nobody', password: 'nope' });
    assert.equal(a.statusCode, 400);
    assert.equal(a.body, b.body);
    for (let i = 0; i < 8; i++) await call('POST', '/api/login', { username: 'x', password: 'y' });
    assert.equal((await call('POST', '/api/login', { username: 'alice', password: PASSWORD })).statusCode, 429);
  });

  it('rejects state changes without the CSRF header', async () => {
    const app = await makeApp();
    const res = await app.inject({ method: 'POST', url: '/api/login', payload: { username: 'a', password: 'b' } });
    assert.equal(res.statusCode, 403);
  });

  it('changing the password signs out other sessions', async () => {
    const app = await makeApp();
    const first = await signedIn(app);
    const second = client(app);
    await second('POST', '/api/login', { username: 'alice', password: PASSWORD });
    assert.equal((await first('POST', '/api/password', { current: PASSWORD, next: 'a different phrase' })).statusCode, 200);
    assert.equal((await first('GET', '/api/accounts')).statusCode, 200);
    assert.equal((await second('GET', '/api/accounts')).statusCode, 401);
  });
});
