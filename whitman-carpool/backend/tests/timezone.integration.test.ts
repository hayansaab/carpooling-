import assert from 'node:assert/strict';
import { test } from 'node:test';
import bcrypt from 'bcryptjs';

// Run against a migrated, disposable local database, never the application database.
const db = new URL(process.env.DATABASE_URL || 'postgresql://invalid/');
if (!['localhost', '127.0.0.1'].includes(db.hostname) || db.pathname !== '/quack_admin_test') {
  throw new Error('These tests require the disposable local quack_admin_test database');
}
process.env.VERCEL = '1'; // Import the real app without opening its normal listener.
process.env.JWT_SECRET = 'admin-integration-test-secret-only-32-characters';
process.env.RESEND_API_KEY = 'integration-test-no-network';
process.env.FRONTEND_URL = 'http://localhost:3108';

void test('members confirm a time zone and rides keep theirs', async (t) => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) =>
    String(input) === 'https://api.resend.com/emails' ? new Response('{}', { status: 200 }) : realFetch(input, init);
  const { app, prisma } = await import('../src/index.js');
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api`;
  const request = async (path: string, method = 'GET', body?: unknown, token?: string) => {
    const response = await realFetch(`${base}${path}`, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() as any };
  };
  const password = 'Local-test-password-42';
  const suffix = Date.now();
  const passwordHash = await bcrypt.hash(password, 12);
  const makeUser = (name: string, isAdmin = false) => prisma.user.create({
    data: { email: `${name}-${suffix}@whitman.edu`, name, passwordHash, isVerified: true, isAdmin, avatarUrl: '/test-avatar.svg' },
  });
  const login = async (email: string) => (await request('/auth/login', 'POST', { email, password })).body.token as string;
  const driver = await makeUser('tz-driver');
  const token = await login(driver.email);
  const soon = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const ride = (extra: object = {}) => request('/rides', 'POST', { origin: 'Walla Walla, WA', destination: 'Seattle, WA', departureDate: soon, departureTime: '09:00', totalSeats: 2, ...extra }, token);

  try {
    await t.test('a new member has no confirmed zone, and rides default to campus time', async () => {
      assert.equal((await request('/auth/me', 'GET', undefined, token)).body.user.timeZone, null);
      const res = await ride();
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.equal(res.body.ride.timeZone, 'America/Los_Angeles');
    });

    await t.test('a confirmed zone is saved, returned at sign-in, and used for new rides', async () => {
      assert.equal((await request('/users/me', 'PATCH', { timeZone: 'Mars/Olympus_Mons' }, token)).status, 400);
      const saved = await request('/users/me', 'PATCH', { timeZone: 'America/New_York' }, token);
      assert.equal(saved.status, 200); assert.equal(saved.body.user.timeZone, 'America/New_York');
      assert.equal((await request('/auth/login', 'POST', { email: driver.email, password })).body.user.timeZone, 'America/New_York');
      assert.equal((await request('/auth/me', 'GET', undefined, token)).body.user.timeZone, 'America/New_York');
      const res = await ride();
      assert.equal(res.body.ride.timeZone, 'America/New_York');
    });

    await t.test('a ride can be posted in another zone, which every view returns', async () => {
      assert.equal((await ride({ timeZone: 'Not/AZone' })).status, 400);
      const res = await ride({ timeZone: 'America/Denver' });
      assert.equal(res.body.ride.timeZone, 'America/Denver');
      assert.equal((await request(`/rides/${res.body.ride.id}`, 'GET', undefined, token)).body.ride.timeZone, 'America/Denver');
      const mine = await request('/users/me/rides', 'GET', undefined, token);
      assert(mine.body.driving.some((r: any) => r.id === res.body.ride.id && r.timeZone === 'America/Denver'));
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
    await prisma.$disconnect(); globalThis.fetch = realFetch;
  }
});
