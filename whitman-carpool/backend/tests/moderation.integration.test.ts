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

void test('admins take down reported posts with a reason', async (t) => {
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

  const admin = await makeUser('mod-admin', true);
  const owner = await makeUser('mod-owner');
  const reporter = await makeUser('mod-reporter');
  const adminToken = await login(admin.email);
  const ownerToken = await login(owner.email);
  const reporterToken = await login(reporter.email);
  assert(adminToken && ownerToken && reporterToken);

  const soon = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  const makePosts = (userId: string, tag: string) => Promise.all([
    prisma.ride.create({ data: { driverId: userId, origin: 'Walla Walla, WA', destination: `Seattle ${tag}`, departureDate: soon, departureTime: '09:00', totalSeats: 3, availableSeats: 3 } }),
    prisma.rideRequest.create({ data: { requesterId: userId, origin: 'Walla Walla, WA', destination: `Portland ${tag}`, preferredDate: soon } }),
    prisma.housingListing.create({ data: { ownerId: userId, type: 'SUBLET', title: `Room ${tag}`, description: 'A room', rentMonthly: 500, availableFrom: new Date() } }),
    prisma.marketItem.create({ data: { sellerId: userId, title: `Desk ${tag}`, description: 'A desk', category: 'FURNITURE', condition: 'GOOD', price: 20 } }),
    prisma.lostFoundPost.create({ data: { posterId: userId, kind: 'FOUND', title: `Keys ${tag}`, description: 'Some keys', category: 'KEYS', happenedOn: new Date() } }),
  ]);
  const removedNotices = async () => (await prisma.notification.findMany({ where: { userId: owner.id, type: 'CONTENT_REMOVED' } })).map((n) => n.message);

  try {
    const [ride, rideRequest, listing, item, post] = await makePosts(owner.id, `a${suffix}`);
    const targets = [
      { name: 'ride', path: `/rides/${ride.id}`, report: { reportedRideId: ride.id }, check: async () => (await prisma.ride.findUniqueOrThrow({ where: { id: ride.id } })).status, down: 'CANCELLED' },
      { name: 'ride request', path: `/ride-requests/${rideRequest.id}`, report: { reportedRequestId: rideRequest.id }, check: async () => (await prisma.rideRequest.findUniqueOrThrow({ where: { id: rideRequest.id } })).status, down: 'CANCELLED' },
      { name: 'listing', path: `/housing/${listing.id}`, report: { reportedListingId: listing.id }, check: async () => (await prisma.housingListing.findUniqueOrThrow({ where: { id: listing.id } })).status, down: 'REMOVED' },
      { name: 'item', path: `/marketplace/${item.id}`, report: { reportedItemId: item.id }, check: async () => (await prisma.marketItem.findUniqueOrThrow({ where: { id: item.id } })).status, down: 'REMOVED' },
      { name: 'lost & found post', path: `/lost-found/${post.id}`, report: { reportedPostId: post.id }, check: async () => (await prisma.lostFoundPost.findUniqueOrThrow({ where: { id: post.id } })).status, down: 'REMOVED' },
    ];

    for (const target of targets) {
      await t.test(`${target.name}: report, then admin removal with a reason`, async () => {
        const filed = await request('/reports', 'POST', { ...target.report, reason: 'This breaks the rules' }, reporterToken);
        assert.equal(filed.status, 201, JSON.stringify(filed.body));
        const inbox = await request('/admin/reports?status=PENDING', 'GET', undefined, adminToken);
        assert(inbox.body.reports.some((r: any) => r.id === filed.body.reportId));

        // Another member can't remove it, and an admin must give a reason
        assert.equal((await request(target.path, 'DELETE', { reason: 'Nope nope' }, reporterToken)).status, 403);
        assert.equal((await request(target.path, 'DELETE', {}, adminToken)).status, 400);
        assert.equal((await request(target.path, 'DELETE', { reason: 'bad' }, adminToken)).status, 400);
        assert.notEqual(await target.check(), target.down);

        const removed = await request(target.path, 'DELETE', { reason: 'Violates community guidelines' }, adminToken);
        assert.equal(removed.status, 200, JSON.stringify(removed.body));
        assert.equal(await target.check(), target.down);
        assert.equal((await prisma.report.findUniqueOrThrow({ where: { id: filed.body.reportId } })).status, 'RESOLVED');
        assert((await removedNotices()).some((m) => m.includes('Violates community guidelines')));
      });
    }

    await t.test('owners still remove their own posts without a reason', async () => {
      const [ownRide, ownRequest, ownListing, ownItem, ownPost] = await makePosts(owner.id, `own${suffix}`);
      const before = (await removedNotices()).length;
      for (const path of [`/rides/${ownRide.id}`, `/ride-requests/${ownRequest.id}`, `/housing/${ownListing.id}`, `/marketplace/${ownItem.id}`, `/lost-found/${ownPost.id}`]) {
        assert.equal((await request(path, 'DELETE', undefined, ownerToken)).status, 200, path);
      }
      assert.equal((await prisma.marketItem.findUniqueOrThrow({ where: { id: ownItem.id } })).status, 'CANCELLED');
      assert.equal((await removedNotices()).length, before);
    });

    await t.test("a disabled member's posts drop out of browse", async () => {
      const tag = `vis${suffix}`;
      await makePosts(owner.id, tag);
      const browse = async () => {
        const [rides, requests, housing, market, lostFound] = await Promise.all([
          request('/rides', 'GET', undefined, reporterToken),
          request('/ride-requests', 'GET', undefined, reporterToken),
          request(`/housing?q=${tag}`, 'GET', undefined, reporterToken),
          request(`/marketplace?q=${tag}`, 'GET', undefined, reporterToken),
          request(`/lost-found?q=${tag}`, 'GET', undefined, reporterToken),
        ]);
        return [
          rides.body.rides.filter((r: any) => r.destination.includes(tag)).length,
          requests.body.requests.filter((r: any) => r.destination.includes(tag)).length,
          housing.body.listings.length,
          market.body.items.length,
          lostFound.body.posts.length,
        ];
      };
      assert.deepEqual(await browse(), [1, 1, 1, 1, 1]);
      assert.equal((await request(`/admin/users/${owner.id}`, 'PATCH', { disabled: true, reason: 'Repeated violations' }, adminToken)).status, 200);
      assert.deepEqual(await browse(), [0, 0, 0, 0, 0]);
      assert.equal((await request(`/admin/users/${owner.id}`, 'PATCH', { disabled: false }, adminToken)).status, 200);
      assert.deepEqual(await browse(), [1, 1, 1, 1, 1]);
    });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
    await prisma.$disconnect(); globalThis.fetch = realFetch;
  }
});
