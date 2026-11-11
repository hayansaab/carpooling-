# Whitman Carpool 🚗

A secure, mobile-first carpooling platform for Whitman College students. Share rides, save money, reduce emissions, and build community.

![Whitman Carpool](https://img.shields.io/badge/Whitman-Carpool-002855?style=for-the-badge)

## Features

- **🔐 Secure Authentication** - Whitman-only access with @whitman.edu email verification
- **🚗 Ride Offers** - Post rides with seats, dates, and contribution suggestions
- **🙋 Ride Requests** - Request rides when no suitable offers exist; drivers offer a ride and you accept or decline
- **🔔 Notifications** - In-app bell for offers, seat requests, approvals and cancellations, with optional email
- **📊 Admin Dashboard** - Track platform metrics and sustainability impact
- **🌱 Sustainability Metrics** - CO₂ saved, miles reduced, equivalent trees planted
- **📱 Mobile-First Design** - Responsive UI that works on all devices
- **🛡️ Safety Features** - User verification, ride reporting, contact privacy

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React 18 + TypeScript + Tailwind CSS |
| Backend | Node.js + Express + TypeScript |
| Database | PostgreSQL + Prisma ORM |
| Auth | JWT + bcrypt (SSO-ready abstraction) |

## Quick Start

### Prerequisites

- Node.js 18+
- PostgreSQL 14+
- npm or yarn

### 1. Clone & Install

```bash
# Clone the repository
git clone <repo-url>
cd whitman-carpool

# Install backend dependencies
cd backend
npm install

# Install frontend dependencies
cd ../frontend
npm install
```

### 2. Database Setup

```bash
# Create PostgreSQL database
createdb whitman_carpool

# Or with psql
psql -c "CREATE DATABASE whitman_carpool;"
```

### 3. Environment Configuration

```bash
# Backend
cd backend
cp .env.example .env

# Edit .env with your database URL, and generate a JWT secret with:
#   openssl rand -base64 48
```

### 4. Run Database Migrations

```bash
cd backend
npx prisma migrate dev --name init
```

### 5. Seed Sample Data (Optional)

```bash
cd backend
npm run db:seed
```

This creates an admin and two test users, and prints their logins when it finishes. It deletes every table first, so it refuses to run against a non-local database.

### 6. Start Development Servers

```bash
# Terminal 1: Backend
cd backend
npm run dev

# Terminal 2: Frontend
cd frontend
npm run dev
```

Access the app at **http://localhost:5173**

### Deploy on Vercel

Create a Vercel project with this repository's root as the project root. The
root `vercel.json` builds `whitman-carpool/backend` as an Express service and
`whitman-carpool/frontend` as a Vite service. Public `/api/*` requests go to the
backend, and all other paths go to the frontend. The frontend's own rewrite
serves `index.html` for client-side routes such as `/rides/123`.

Set `DATABASE_URL` and `JWT_SECRET` (a random value of 32+ characters, e.g. from
`openssl rand -base64 48`) in the Vercel project environment as sensitive variables. Set
`RESEND_API_KEY` and `RESEND_FROM` if email verification is enabled. Before the
first deployment against a new database, apply the checked-in migrations with
`npx prisma migrate deploy` from `whitman-carpool/backend` using that database's
`DATABASE_URL`. Repeat when new migrations are added. The backend generates the
Prisma client during dependency installation.

The browser uses same-origin `/api` URLs. It cannot use a service binding because
bindings are only available to server-side functions at runtime. The current
backend has no calls to the frontend or another internal service, so this
project does not declare any service bindings. For local integration through
Vercel's routing, run `vercel dev -L` from the repository root.

## Project Structure

```
whitman-carpool/
├── backend/
│   ├── src/
│   │   ├── index.ts           # Express server entry
│   │   ├── routes/            # API route handlers
│   │   │   ├── auth.ts        # Authentication
│   │   │   ├── rides.ts       # Ride CRUD & claims
│   │   │   ├── rideRequests.ts
│   │   │   ├── users.ts       # Profile management
│   │   │   ├── admin.ts       # Dashboard stats
│   │   │   └── reports.ts     # Safety reports
│   │   └── middleware/
│   │       └── auth.ts        # JWT verification
│   ├── prisma/
│   │   ├── schema.prisma      # Database schema
│   │   └── seed.ts            # Sample data
│   └── package.json
│
├── frontend/
│   ├── src/
│   │   ├── App.tsx            # Routes & auth guards
│   │   ├── main.tsx           # React entry
│   │   ├── components/
│   │   │   └── Layout.tsx     # Navigation shell
│   │   ├── pages/
│   │   │   ├── LoginPage.tsx
│   │   │   ├── RegisterPage.tsx
│   │   │   ├── BrowseRidesPage.tsx
│   │   │   ├── PostRidePage.tsx
│   │   │   ├── RideDetailsPage.tsx
│   │   │   ├── RideRequestsPage.tsx
│   │   │   ├── MyRidesPage.tsx
│   │   │   ├── ProfilePage.tsx
│   │   │   └── AdminDashboard.tsx
│   │   ├── context/
│   │   │   └── AuthContext.tsx
│   │   ├── utils/
│   │   │   └── api.ts         # API client
│   │   └── types/
│   │       └── index.ts
│   └── package.json
│
└── ARCHITECTURE.md            # Detailed system design
```

## API Endpoints

### Authentication
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/auth/register` | Create account |
| POST | `/auth/login` | Get JWT token |
| GET | `/auth/me` | Get current user |

### Rides
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/rides` | List rides (with filters) |
| POST | `/rides` | Create ride offer |
| GET | `/rides/:id` | Get ride details |
| POST | `/rides/:id/claim` | Request a seat |
| PATCH | `/rides/:id/claims/:claimId` | Accept/reject request |
| DELETE | `/rides/:id` | Cancel ride |

### Ride Requests
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/ride-requests` | List open requests |
| POST | `/ride-requests` | Create ride request |
| POST | `/ride-requests/:id/offer` | Offer to fulfill |

### Users
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/users/me` | Get profile |
| PATCH | `/users/me` | Update profile |
| GET | `/users/me/rides` | My rides & requests |

### Admin
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/admin/stats` | Dashboard metrics |
| GET | `/admin/reports` | View reports |

## Admin dashboard

Open `/admin` as an administrator and use the top-left menu to switch between
Analytics, Members, Reports and feedback, and Website settings.

- Members supports name/email search, paginated results, invitations, and disabling
  or re-enabling accounts. Disabling requires a reason, revokes sessions and email
  codes, and blocks login and password reset. Administrator accounts are protected.
- Public registration remains restricted to `@whitman.edu`. An admin invitation
  explicitly permits a specific outside email address. The recipient requests a
  code through the account-setup link and chooses their own password; access still
  requires email verification and profile setup. Invitations can be resent.
- Reports and feedback have separate queues. Resolved items show checkmarks and
  can be reopened. Feedback uses the existing `DONE` status for resolved items.
- Website settings persist switches for Rides, Housing, Marketplace, Lost & found,
  and Events. Disabled sections disappear from navigation and show an unavailable
  page on direct visits. Service APIs and new conversations for those services are
  blocked; existing inbox conversations remain available. Content is retained.
  Other open tabs refresh settings every 30 seconds or when focused. Events uses
  its existing frontend implementation and the same page/navigation switch.

Before deploying this change, run `npx prisma migrate deploy` from `backend`
against the intended database. The `20261028120000_admin_controls` migration adds
account-access fields and website settings; existing sections default to enabled.
Set `FRONTEND_URL` to the public website URL so invitation links point to the
correct site, alongside the existing `RESEND_API_KEY` and `RESEND_FROM` settings.

Access-control integration tests use the real API and a disposable local PostgreSQL
database named `quack_admin_test`. Apply migrations to that database, then run
`DATABASE_URL=postgresql://USER@127.0.0.1:PORT/quack_admin_test npm run test:admin`
from `backend`. The tests refuse non-local or differently named databases, simulate
email delivery, and leave test fixtures in this disposable database for inspection.

## Sustainability Metrics

The platform tracks environmental impact:

- **Vehicle Miles Saved**: Each confirmed seat = one less car making the trip
- **CO₂ Avoided**: `miles_saved × 0.404 kg/mile` (EPA average)
- **Equivalent Trees**: `co2_avoided / 21.77 kg/year/tree` (EPA estimate)

## Future Enhancements

1. **Whitman SSO Integration**
   - Replace email/password with SAML/OAuth
   - The `AuthProvider` interface is ready for swap

2. **More notification channels**
   - SMS for ride confirmations
   - Push notifications for mobile

3. **Rating System**
   - Post-ride feedback (1-5 stars)
   - Trust scores displayed on profiles

4. **Enhanced Sustainability**
   - Integration with campus carbon tracking
   - Gamification (badges, leaderboards)

5. **Campus Integration**
   - Embed in Whitman portal
   - Sync with academic calendar for break periods

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make changes and test locally
4. Submit a pull request

## License

Built for Whitman College Sustainability Office.

---

Made with 💙💛 for the Whitman community
