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

void test('admins control which sections each member can use', async (t) => {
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
  const admin = await makeUser('acc-admin', true);
  const a = await makeUser('acc-a');
  const b = await makeUser('acc-b');
  const [adminToken, aToken, bToken] = [await login(admin.email), await login(a.email), await login(b.email)];
  const sections = { rides: '/rides', housing: '/housing', marketplace: '/marketplace', lostFound: '/lost-found' } as const;
  const reach = async (token: string) => Object.fromEntries(await Promise.all(
    Object.entries(sections).map(async ([key, path]) => [key, (await request(path, 'GET', undefined, token)).status])
  ));
  const all200 = { rides: 200, housing: 200, marketplace: 200, lostFound: 200 };

  try {
    await t.test('new members can use every section', async () => {
      assert.deepEqual((await prisma.user.findUniqueOrThrow({ where: { id: a.id } })).blockedFeatures, []);
      assert.deepEqual(await reach(aToken), all200);
      assert.deepEqual((await request('/settings', 'GET', undefined, aToken)).body.blockedFeatures, []);
    });

    await t.test('only admins can change access, and input is validated', async () => {
      assert.equal((await request('/admin/users/access', 'PATCH', { userIds: [a.id], block: ['rides'] }, aToken)).status, 403);
      assert.equal((await request('/admin/users/access', 'PATCH', { userIds: [a.id] }, adminToken)).status, 400);
      assert.equal((await request('/admin/users/access', 'PATCH', { userIds: [a.id], block: ['casino'] }, adminToken)).status, 400);
      assert.equal((await request('/admin/users/access', 'PATCH', { userIds: [a.id], allow: ['rides'], block: ['rides'] }, adminToken)).status, 400);
    });

    await t.test('one member limited to housing only', async () => {
      const res = await request('/admin/users/access', 'PATCH', { userIds: [a.id], allow: ['housing'], block: ['rides', 'marketplace', 'lostFound', 'events'] }, adminToken);
      assert.equal(res.status, 200); assert.equal(res.body.updated, 1);
      assert.deepEqual(await reach(aToken), { rides: 403, housing: 200, marketplace: 403, lostFound: 403 });
      const blocked = await request('/rides', 'GET', undefined, aToken);
      assert.equal(blocked.body.code, 'FEATURE_BLOCKED');
      assert.equal((await request('/users/me/rides', 'GET', undefined, aToken)).status, 403);
      assert.deepEqual((await request('/settings', 'GET', undefined, aToken)).body.blockedFeatures.sort(), ['events', 'lostFound', 'marketplace', 'rides']);
      // Starting a conversation about a blocked section is refused too
      const item = await prisma.marketItem.create({ data: { sellerId: b.id, title: 'Lamp', description: 'A lamp', category: 'FURNITURE', condition: 'GOOD', price: 5 } });
      assert.equal((await request('/conversations', 'POST', { subjectType: 'MARKET', subjectId: item.id }, aToken)).status, 403);
      // Other members are unaffected
      assert.deepEqual(await reach(bToken), all200);
    });

    await t.test('bulk changes touch only the chosen sections and skip admins', async () => {
      const res = await request('/admin/users/access', 'PATCH', { userIds: [a.id, b.id, admin.id], allow: ['marketplace'], block: ['lostFound'] }, adminToken);
      assert.equal(res.status, 200);
      assert.equal(res.body.skippedAdmins, 1);
      assert.deepEqual(await reach(aToken), { rides: 403, housing: 200, marketplace: 200, lostFound: 403 });
      assert.deepEqual(await reach(bToken), { rides: 200, housing: 200, marketplace: 200, lostFound: 403 });
      assert.deepEqual(await reach(adminToken), all200);
      assert.deepEqual((await request('/settings', 'GET', undefined, adminToken)).body.blockedFeatures, []);
    });

    await t.test('access can be restored later', async () => {
      const res = await request('/admin/users/access', 'PATCH', { userIds: [a.id, b.id], allow: ['rides', 'housing', 'marketplace', 'lostFound', 'events'] }, adminToken);
      assert.equal(res.body.updated, 2);
      assert.deepEqual(await reach(aToken), all200);
      assert.deepEqual(await reach(bToken), all200);
      const listed = await request(`/admin/users?search=acc-a-${suffix}`, 'GET', undefined, adminToken);
      assert.deepEqual(listed.body.users[0].blockedFeatures, []);
    });

    await t.test('anonymous settings still load, and anonymous section calls still need sign-in', async () => {
      const anon = await request('/settings');
      assert.equal(anon.status, 200); assert.deepEqual(anon.body.blockedFeatures, []);
      assert.equal((await request('/rides')).status, 401);
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
    await prisma.$disconnect(); globalThis.fetch = realFetch;
  }
});
