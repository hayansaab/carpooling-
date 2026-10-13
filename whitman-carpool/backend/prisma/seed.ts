import { PrismaClient, RideStatus, ParticipantStatus, RequestStatus } from '@prisma/client';
import { randomBytes } from 'crypto';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// The seed wipes every table, so only let it near a local database
function assertSafeToSeed() {
  let host = '';
  try {
    host = new URL(process.env.DATABASE_URL ?? '').hostname;
  } catch {}
  const local = ['localhost', '127.0.0.1', '::1', 'postgres', 'db'].includes(host);
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL || (!local && process.env.ALLOW_REMOTE_SEED !== 'true')) {
    console.error(`Refusing to seed: it deletes every table, and database host "${host}" isn't local. Set ALLOW_REMOTE_SEED=true for a throwaway remote database.`);
    process.exit(1);
  }
}

async function main() {
  assertSafeToSeed();
  console.log('🌱 Seeding database...');

  // Clear existing data
  await prisma.report.deleteMany();
  await prisma.rideParticipant.deleteMany();
  await prisma.rideRequest.deleteMany();
  await prisma.ride.deleteMany();
  await prisma.user.deleteMany();

  // Create users
  const password = process.env.SEED_PASSWORD || randomBytes(12).toString('base64url');
  const passwordHash = await bcrypt.hash(password, 12);

  const admin = await prisma.user.create({
    data: {
      email: 'sustainability@whitman.edu',
      passwordHash,
      name: 'Sustainability Office',
      isAdmin: true,
      isVerified: true,
    },
  });

  const users = await Promise.all([
    prisma.user.create({
      data: {
        email: 'johnson_alex@whitman.edu',
        passwordHash,
        name: 'Alex Johnson',
        classYear: 2026,
        major: 'Environmental Studies',
        pronouns: 'they/them',
        phone: '509-555-0101',
        isVerified: true,
      },
    }),
    prisma.user.create({
      data: {
        email: 'chen_maya@whitman.edu',
        passwordHash,
        name: 'Maya Chen',
        classYear: 2025,
        major: 'Computer Science',
        pronouns: 'she/her',
        phone: '509-555-0102',
        isVerified: true,
      },
    }),
    prisma.user.create({
      data: {
        email: 'patel_raj@whitman.edu',
        passwordHash,
        name: 'Raj Patel',
        classYear: 2027,
        major: 'Economics',
        pronouns: 'he/him',
        phone: '509-555-0103',
        isVerified: true,
      },
    }),
    prisma.user.create({
      data: {
        email: 'williams_sam@whitman.edu',
        passwordHash,
        name: 'Sam Williams',
        classYear: 2026,
        major: 'Biology',
        pronouns: 'she/her',
        phone: '509-555-0104',
        isVerified: true,
      },
    }),
    prisma.user.create({
      data: {
        email: 'garcia_leo@whitman.edu',
        passwordHash,
        name: 'Leo Garcia',
        classYear: 2028,
        major: 'Physics',
        pronouns: 'he/him',
        isVerified: true,
      },
    }),
  ]);

  console.log(`✅ Created ${users.length + 1} users`);

  // Create rides
  const now = new Date();
  const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const twoWeeks = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

  const rides = await Promise.all([
    // Airport trips
    prisma.ride.create({
      data: {
        driverId: users[0].id,
        origin: 'Whitman College',
        destination: 'Seattle-Tacoma International Airport (SEA)',
        departureDate: new Date(nextWeek.setHours(6, 0, 0, 0)),
        departureTime: '06:00',
        totalSeats: 3,
        availableSeats: 2,
        contributionAmount: 25,
        estimatedMiles: 270,
        notes: 'Leaving early for morning flights. Can fit 2 large suitcases.',
        status: RideStatus.ACTIVE,
      },
    }),
    prisma.ride.create({
      data: {
        driverId: users[1].id,
        origin: 'Whitman College',
        destination: 'Portland International Airport (PDX)',
        departureDate: new Date(nextWeek.setHours(14, 0, 0, 0)),
        departureTime: '14:00',
        totalSeats: 4,
        availableSeats: 4,
        contributionAmount: 20,
        estimatedMiles: 240,
        notes: 'Flexible on exact departure time. Happy to stop for food!',
        status: RideStatus.ACTIVE,
      },
    }),
    // Regional trips
    prisma.ride.create({
      data: {
        driverId: users[2].id,
        origin: 'Whitman College',
        destination: 'Spokane',
        departureDate: new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000),
        departureTime: '10:00',
        totalSeats: 3,
        availableSeats: 3,
        contributionAmount: 15,
        estimatedMiles: 150,
        notes: 'Going to the mall, returning same day around 6pm.',
        status: RideStatus.ACTIVE,
      },
    }),
    prisma.ride.create({
      data: {
        driverId: users[3].id,
        origin: 'Whitman College',
        destination: 'Seattle',
        departureDate: twoWeeks,
        departureTime: '08:00',
        totalSeats: 2,
        availableSeats: 1,
        contributionAmount: 30,
        estimatedMiles: 270,
        notes: 'Spring break trip! One-way only.',
        status: RideStatus.ACTIVE,
      },
    }),
    // Completed ride for metrics
    prisma.ride.create({
      data: {
        driverId: users[0].id,
        origin: 'Whitman College',
        destination: 'Tri-Cities Airport (PSC)',
        departureDate: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000),
        departureTime: '15:00',
        totalSeats: 3,
        availableSeats: 0,
        contributionAmount: 10,
        estimatedMiles: 50,
        notes: 'Quick trip to PSC.',
        status: RideStatus.COMPLETED,
      },
    }),
  ]);

  console.log(`✅ Created ${rides.length} rides`);

  // Create ride participants
  await Promise.all([
    // Confirmed passenger on first ride
    prisma.rideParticipant.create({
      data: {
        rideId: rides[0].id,
        passengerId: users[2].id,
        seatsRequested: 1,
        status: ParticipantStatus.CONFIRMED,
      },
    }),
    // Pending request on second ride
    prisma.rideParticipant.create({
      data: {
        rideId: rides[1].id,
        passengerId: users[4].id,
        seatsRequested: 1,
        status: ParticipantStatus.PENDING,
      },
    }),
    // Confirmed on Seattle ride
    prisma.rideParticipant.create({
      data: {
        rideId: rides[3].id,
        passengerId: users[1].id,
        seatsRequested: 1,
        status: ParticipantStatus.CONFIRMED,
      },
    }),
    // Completed ride participants
    prisma.rideParticipant.create({
      data: {
        rideId: rides[4].id,
        passengerId: users[1].id,
        seatsRequested: 2,
        status: ParticipantStatus.CONFIRMED,
      },
    }),
    prisma.rideParticipant.create({
      data: {
        rideId: rides[4].id,
        passengerId: users[3].id,
        seatsRequested: 1,
        status: ParticipantStatus.CONFIRMED,
      },
    }),
  ]);

  console.log('✅ Created ride participants');

  // Create ride requests
  await Promise.all([
    prisma.rideRequest.create({
      data: {
        requesterId: users[4].id,
        origin: 'Whitman College',
        destination: 'Boise, ID',
        preferredDate: new Date(nextWeek.getTime() + 2 * 24 * 60 * 60 * 1000),
        flexibleDates: 'Can leave Friday or Saturday',
        notes: 'Need to get home for family event. One bag.',
        status: RequestStatus.OPEN,
      },
    }),
    prisma.rideRequest.create({
      data: {
        requesterId: users[2].id,
        origin: 'Whitman College',
        destination: 'Portland',
        preferredDate: twoWeeks,
        flexibleDates: 'Flexible within 2 days',
        notes: 'Spring break - any Portland drop-off works!',
        status: RequestStatus.OPEN,
      },
    }),
  ]);

  console.log('✅ Created ride requests');

  console.log('');
  console.log('🎉 Seeding complete!');
  console.log('');
  console.log('Test accounts:');
  console.log(`  Admin: sustainability@whitman.edu / ${password}`);
  console.log(`  User:  johnson_alex@whitman.edu / ${password}`);
  console.log(`  User:  chen_maya@whitman.edu / ${password}`);
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
