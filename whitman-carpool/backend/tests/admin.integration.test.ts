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

void test('admin access, membership and website controls', async (t) => {
  const realFetch = globalThis.fetch;
  const emails: { to: string[]; text: string }[] = [];
  let failEmail = false;
  globalThis.fetch = async (input, init) => {
    if (String(input) === 'https://api.resend.com/emails') {
      emails.push(JSON.parse(String(init?.body)));
      return new Response('{}', { status: failEmail ? 503 : 200 });
    }
    return realFetch(input, init);
  };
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
  let adminToken: string;
  let memberToken: string;
  let outsiderId: string;
  let outsiderToken: string;
  let adminId: string;
  let memberId: string;
  const suffix = Date.now();
  const adminEmail = `admin-${suffix}@whitman.edu`;
  const memberEmail = `member-${suffix}@whitman.edu`;
  const outsiderEmail = `guest-${suffix}@example.org`;
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const admin = await prisma.user.create({ data: { email: adminEmail, name: 'Dashboard Admin', passwordHash, isVerified: true, isAdmin: true, avatarUrl: '/test-avatar.svg' } });
    const member = await prisma.user.create({ data: { email: memberEmail, name: 'Test Member', passwordHash, isVerified: true, avatarUrl: '/test-avatar.svg' } });
    adminId = admin.id; memberId = member.id;
    console.log(`Local admin fixture: ${adminEmail}`);
    adminToken = (await request('/auth/login', 'POST', { email: adminEmail, password })).body.token;
    memberToken = (await request('/auth/login', 'POST', { email: memberEmail, password })).body.token;
    assert(adminToken && memberToken);

    await t.test('admin routes deny anonymous and ordinary members', async () => {
      assert.equal((await request('/admin/users')).status, 401);
      assert.equal((await request('/admin/users', 'GET', undefined, memberToken)).status, 403);
      assert.equal((await request('/admin/users', 'POST', { name: 'Intruder', email: 'intruder@example.org' }, memberToken)).status, 403);
      assert.equal((await request('/admin/settings', 'PATCH', { key: 'rides', enabled: false }, memberToken)).status, 403);
    });
    await t.test('public signup stays Whitman-only; admin invites require email ownership', async () => {
      assert.equal((await request('/auth/register', 'POST', { name: 'Outside', email: outsiderEmail, password })).status, 400);
      const added = await request('/admin/users', 'POST', { name: 'Invited Guest', email: ` ${outsiderEmail.toUpperCase()} ` }, adminToken);
      assert.equal(added.status, 201); assert.equal(added.body.invitationSent, true);
      outsiderId = added.body.user.id;
      const user = await prisma.user.findUniqueOrThrow({ where: { id: outsiderId } });
      assert.equal(user.externalAccessAllowed, true); assert.equal(user.isVerified, false); assert.equal(user.isAdmin, false);
      assert(emails.at(-1)?.text.includes('/forgot-password?email='));
      assert.equal((await request('/auth/login', 'POST', { email: outsiderEmail, password })).status, 401);
      assert.equal((await request('/admin/users', 'POST', { name: 'Duplicate', email: outsiderEmail }, adminToken)).status, 409);
      await request('/auth/forgot-password', 'POST', { email: outsiderEmail });
      const code = (await prisma.user.findUniqueOrThrow({ where: { id: outsiderId } })).verificationCode;
      assert(code);
      const reset = await request('/auth/reset-password', 'POST', { email: outsiderEmail, code, password });
      assert.equal(reset.status, 200); outsiderToken = reset.body.token;
      assert.equal((await request('/auth/me', 'GET', undefined, outsiderToken)).status, 200);
      assert.equal((await request('/auth/reset-password', 'POST', { email: outsiderEmail, code, password })).status, 400);
      assert.equal((await request('/auth/login', 'POST', { email: outsiderEmail, password })).status, 200);
    });
    await t.test('disabling revokes sessions and blocks login, verification and password reset', async () => {
      await request('/auth/forgot-password', 'POST', { email: outsiderEmail });
      const oldCode = (await prisma.user.findUniqueOrThrow({ where: { id: outsiderId } })).verificationCode;
      assert.equal((await request(`/admin/users/${outsiderId}`, 'PATCH', { disabled: true }, adminToken)).status, 400);
      assert.equal((await request(`/admin/users/${outsiderId}`, 'PATCH', { disabled: true, reason: 'Policy violation' }, adminToken)).status, 200);
      assert.equal((await request('/auth/me', 'GET', undefined, outsiderToken)).status, 401);
      assert.equal((await request('/auth/login', 'POST', { email: outsiderEmail, password })).status, 403);
      const beforeEmails = emails.length;
      assert.equal((await request('/auth/forgot-password', 'POST', { email: outsiderEmail })).status, 200);
      assert.equal(emails.length, beforeEmails);
      assert.equal((await request('/auth/reset-password', 'POST', { email: outsiderEmail, code: oldCode, password })).status, 400);
      assert.equal((await request('/auth/verify', 'POST', { email: outsiderEmail, code: oldCode })).status, 400);
      assert.equal((await request(`/admin/users/${outsiderId}`, 'PATCH', { disabled: false }, adminToken)).status, 200);
      assert.equal((await request('/auth/me', 'GET', undefined, outsiderToken)).status, 401);
      assert.equal((await request('/auth/login', 'POST', { email: outsiderEmail, password })).status, 200);
      assert.equal((await request(`/admin/users/${adminId}`, 'PATCH', { disabled: true, reason: 'test' }, adminToken)).status, 400);
    });
    await t.test('outside accounts without an explicit exception cannot sign in', async () => {
      await prisma.user.update({ where: { id: outsiderId }, data: { externalAccessAllowed: false } });
      assert.equal((await request('/auth/login', 'POST', { email: outsiderEmail, password })).status, 403);
      const beforeEmails = emails.length;
      await request('/auth/forgot-password', 'POST', { email: outsiderEmail });
      assert.equal(emails.length, beforeEmails);
      await prisma.user.update({ where: { id: outsiderId }, data: { externalAccessAllowed: true } });
    });
    await t.test('search and pagination return only safe member fields', async () => {
      const result = await request(`/admin/users?search=${encodeURIComponent(outsiderEmail)}&page=1`, 'GET', undefined, adminToken);
      assert.equal(result.status, 200); assert.equal(result.body.total, 1);
      assert.equal(result.body.users[0].email, outsiderEmail);
      assert.equal(result.body.users[0].passwordHash, undefined);
      assert.equal(result.body.users[0].verificationCode, undefined);
      assert.equal((await request('/admin/users?page=-1', 'GET', undefined, adminToken)).status, 400);
    });
    await t.test('settings persist and block both browse and write APIs', async () => {
      for (const [key, path] of [['rides', '/rides'], ['housing', '/housing'], ['marketplace', '/marketplace'], ['lostFound', '/lost-found'], ['events', null]] as const) {
        assert.equal((await request('/admin/settings', 'PATCH', { key, enabled: false }, adminToken)).status, 200);
        assert.equal((await request('/settings')).body.features[key], false);
        if (path) {
          assert.equal((await request(path, 'GET', undefined, memberToken)).status, 403);
          assert.equal((await request(path, 'POST', {}, memberToken)).status, 403);
        }
        if (key === 'rides') {
          assert.equal((await request('/ride-requests', 'GET', undefined, memberToken)).status, 403);
          assert.equal((await request('/users/me/rides', 'GET', undefined, memberToken)).status, 403);
          assert.equal((await request('/conversations', 'POST', { subjectType: 'RIDE', subjectId: '00000000-0000-4000-8000-000000000000' }, memberToken)).status, 403);
        }
        assert.equal((await request('/admin/settings', 'PATCH', { key, enabled: true }, adminToken)).status, 200);
        if (path) assert.equal((await request(path, 'GET', undefined, memberToken)).status, 200);
      }
      assert.equal((await request('/admin/settings', 'PATCH', { key: 'admin', enabled: false }, adminToken)).status, 400);
      assert.equal((await request('/admin/settings', 'PATCH', { key: 'rides', enabled: 'false' }, adminToken)).status, 400);
    });
    await t.test('resolved reports and feedback persist and reopen', async () => {
      const report = await prisma.report.create({ data: { reporterId: memberId, reportedUserId: outsiderId, reason: 'Test report' } });
      const feedback = await prisma.feedback.create({ data: { userId: memberId, kind: 'IDEA', message: 'Test feedback' } });
      assert.equal((await request(`/admin/reports/${report.id}`, 'PATCH', { status: 'RESOLVED' }, adminToken)).status, 200);
      assert.equal((await request(`/admin/feedback/${feedback.id}`, 'PATCH', { status: 'DONE' }, adminToken)).status, 200);
      assert.equal((await prisma.report.findUniqueOrThrow({ where: { id: report.id } })).status, 'RESOLVED');
      assert.equal((await prisma.feedback.findUniqueOrThrow({ where: { id: feedback.id } })).status, 'DONE');
      assert.equal((await request(`/admin/reports/${report.id}`, 'PATCH', { status: 'PENDING' }, adminToken)).status, 200);
      assert.equal((await request(`/admin/feedback/${feedback.id}`, 'PATCH', { status: 'NEW' }, adminToken)).status, 200);
    });
    await t.test('failed invite delivery leaves a recoverable member and can be retried', async () => {
      await prisma.rateLimit.deleteMany({ where: { key: `admin-invite:${adminId}` } });
      failEmail = true;
      const result = await request('/admin/users', 'POST', { name: 'Delivery Test', email: `retry-${suffix}@example.org` }, adminToken);
      assert.equal(result.status, 201); assert.equal(result.body.invitationSent, false);
      failEmail = false;
      assert.equal((await request(`/admin/users/${result.body.user.id}/invite`, 'POST', {}, adminToken)).status, 200);
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
    await prisma.$disconnect(); globalThis.fetch = realFetch;
  }
});
