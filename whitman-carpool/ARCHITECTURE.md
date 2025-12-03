# Whitman Carpool - Architecture & Design Document

## Overview

Whitman Carpool is a secure, mobile-first carpooling platform designed specifically for Whitman College students. It replaces fragmented email-based ride coordination with a streamlined web application that promotes sustainability, safety, and community connection.

## Tech Stack

| Layer | Technology | Rationale |
|-------|------------|-----------|
| Frontend | React 18 + TypeScript | Type safety, modern hooks, great DX |
| Styling | Tailwind CSS | Utility-first, responsive, accessible |
| State | React Context + hooks | Simple, sufficient for this scope |
| Backend | Node.js + Express + TypeScript | Familiar, fast development |
| Database | PostgreSQL + Prisma ORM | Relational data, type-safe queries |
| Auth | JWT + bcrypt | SSO-ready abstraction layer |

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                         Frontend (React)                         │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────┐ │
│  │  Browse  │ │  Post    │ │ Requests │ │ My Rides │ │ Admin  │ │
│  │  Rides   │ │  Ride    │ │          │ │          │ │Dashboard│ │
│  └────┬─────┘ └────┬─────┘ └────┬─────┘ └────┬─────┘ └───┬────┘ │
│       │            │            │            │           │       │
│  ┌────┴────────────┴────────────┴────────────┴───────────┴────┐ │
│  │                    AuthContext + API Client                 │ │
│  └─────────────────────────────┬───────────────────────────────┘ │
└────────────────────────────────┼─────────────────────────────────┘
                                 │ HTTP/REST
┌────────────────────────────────┼─────────────────────────────────┐
│                         Backend (Express)                        │
│  ┌─────────────────────────────┴───────────────────────────────┐ │
│  │                     API Routes Layer                         │ │
│  │  /auth  /rides  /ride-requests  /users  /admin  /reports    │ │
│  └────┬─────────────────────────────────────────────────────────┘ │
│       │                                                          │
│  ┌────┴───────────────────────────────────────────────────────┐ │
│  │  Middleware: authMiddleware, adminMiddleware, validation   │ │
│  └────┬───────────────────────────────────────────────────────┘ │
│       │                                                          │
│  ┌────┴───────────────────────────────────────────────────────┐ │
│  │              Services Layer (Business Logic)                │ │
│  │   AuthService  RideService  MetricsService  ReportService  │ │
│  └────┬───────────────────────────────────────────────────────┘ │
│       │                                                          │
│  ┌────┴───────────────────────────────────────────────────────┐ │
│  │                    Prisma ORM Layer                         │ │
│  └────┬───────────────────────────────────────────────────────┘ │
└───────┼──────────────────────────────────────────────────────────┘
        │
┌───────┴──────────────────────────────────────────────────────────┐
│                      PostgreSQL Database                          │
│  Tables: User, Ride, RideRequest, RideParticipant, Report        │
└──────────────────────────────────────────────────────────────────┘
```

## Data Model (ERD)

### Entity Relationship Diagram

```
┌─────────────────┐       ┌─────────────────────┐
│      User       │       │        Ride         │
├─────────────────┤       ├─────────────────────┤
│ id (PK)         │──────<│ id (PK)             │
│ email           │       │ driverId (FK→User)  │
│ passwordHash    │       │ origin              │
│ name            │       │ destination         │
│ phone           │       │ departureDate       │
│ classYear       │       │ departureTime       │
│ major           │       │ totalSeats          │
│ pronouns        │       │ availableSeats      │
│ isVerified      │       │ contributionAmount  │
│ isAdmin         │       │ notes               │
│ createdAt       │       │ status              │
│ updatedAt       │       │ estimatedMiles      │
└────────┬────────┘       │ createdAt           │
         │                └──────────┬──────────┘
         │                           │
         │    ┌──────────────────────┘
         │    │
         │    ▼
         │  ┌─────────────────────────┐
         │  │   RideParticipant       │
         │  ├─────────────────────────┤
         ├─>│ id (PK)                 │
         │  │ rideId (FK→Ride)        │
         │  │ passengerId (FK→User)   │
         │  │ status (pending/        │
         │  │   confirmed/rejected)   │
         │  │ seatsRequested          │
         │  │ createdAt               │
         │  └─────────────────────────┘
         │
         │  ┌─────────────────────────┐
         │  │     RideRequest         │
         │  ├─────────────────────────┤
         ├─>│ id (PK)                 │
         │  │ requesterId (FK→User)   │
         │  │ origin                  │
         │  │ destination             │
         │  │ preferredDate           │
         │  │ flexibleDates           │
         │  │ notes                   │
         │  │ status                  │
         │  │ fulfilledByRideId (FK)  │
         │  │ createdAt               │
         │  └─────────────────────────┘
         │
         │  ┌─────────────────────────┐
         │  │        Report           │
         │  ├─────────────────────────┤
         └─>│ id (PK)                 │
            │ reporterId (FK→User)    │
            │ reportedUserId (FK)     │
            │ reportedRideId (FK)     │
            │ reason                  │
            │ description             │
            │ status                  │
            │ createdAt               │
            └─────────────────────────┘
```

### Table Descriptions

**User**
- Core user entity for all authenticated Whitman students
- `isVerified`: True if email confirmed (all @whitman.edu emails auto-verified in MVP)
- `isAdmin`: Sustainability/Communications office staff
- `phone`: Only revealed to confirmed ride participants

**Ride**
- Represents a driver offering seats
- `estimatedMiles`: Used for sustainability calculations
- `status`: ACTIVE, COMPLETED, CANCELLED
- `availableSeats`: Decremented when seats are confirmed

**RideParticipant**
- Junction table for riders claiming seats
- `status`: PENDING (awaiting driver approval), CONFIRMED, REJECTED, CANCELLED

**RideRequest**
- Riders looking for a ride (no existing offer matched)
- `flexibleDates`: JSON or text field for date flexibility
- `fulfilledByRideId`: Links to ride if a driver responds

**Report**
- Safety mechanism for flagging concerns
- Visible only to admins for moderation

## Sustainability Metrics Calculation

### Vehicle Miles Saved
```
For each CONFIRMED RideParticipant:
  miles_saved += ride.estimatedMiles * participant.seatsRequested

Logic: Each confirmed seat represents one fewer car making the same trip.
```

### CO₂ Emissions Avoided
```
CO2_FACTOR = 0.404 kg CO₂ per mile (EPA average for passenger vehicles)

emissions_avoided = total_miles_saved * CO2_FACTOR
```

### Dashboard Aggregations
- **Rides by Destination**: GROUP BY destination, COUNT(*)
- **Peak Travel Dates**: GROUP BY departureDate, COUNT(*)
- **Seat Fill Rate**: SUM(confirmed_seats) / SUM(total_seats)

## Authentication Flow

```
┌──────────┐     ┌──────────┐     ┌──────────┐
│  Client  │     │  Server  │     │ Database │
└────┬─────┘     └────┬─────┘     └────┬─────┘
     │                │                │
     │  POST /auth/register            │
     │  {email, password, name}        │
     │───────────────>│                │
     │                │  Hash password │
     │                │  Insert user   │
     │                │───────────────>│
     │                │<───────────────│
     │                │  Generate JWT  │
     │<───────────────│                │
     │  {token, user} │                │
     │                │                │
     │  GET /api/* with                │
     │  Authorization: Bearer <token>  │
     │───────────────>│                │
     │                │  Verify JWT    │
     │                │  Attach user   │
     │                │───────────────>│
     │<───────────────│<───────────────│
```

### SSO Abstraction
The auth service is designed with a clean interface:
```typescript
interface AuthProvider {
  authenticate(credentials: any): Promise<User>;
  validateSession(token: string): Promise<User | null>;
}
```

To integrate Whitman SSO later:
1. Implement `WhitmanSSOProvider` with SAML/OAuth
2. Swap the provider in config
3. No changes needed in routes or frontend

## API Endpoints Summary

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | /auth/register | No | Create account |
| POST | /auth/login | No | Get JWT token |
| GET | /auth/me | Yes | Current user |
| GET | /rides | Yes | List rides (with filters) |
| POST | /rides | Yes | Create ride offer |
| GET | /rides/:id | Yes | Get ride details |
| POST | /rides/:id/claim | Yes | Claim seat |
| PATCH | /rides/:id/claims/:claimId | Yes | Accept/reject claim |
| DELETE | /rides/:id | Yes | Cancel ride (owner only) |
| GET | /ride-requests | Yes | List ride requests |
| POST | /ride-requests | Yes | Create ride request |
| POST | /ride-requests/:id/offer | Yes | Driver offers ride |
| GET | /users/me/rides | Yes | My rides (driving + riding) |
| PATCH | /users/me | Yes | Update profile |
| POST | /reports | Yes | Submit report |
| GET | /admin/stats | Admin | Dashboard metrics |
| GET | /admin/reports | Admin | View reports |

## Security Considerations

1. **Authentication**: JWT with httpOnly cookies option, short expiry
2. **Authorization**: Middleware checks on protected routes
3. **Data Privacy**: Phone numbers only visible post-confirmation
4. **Input Validation**: Zod schemas on all endpoints
5. **SQL Injection**: Prisma parameterized queries
6. **XSS**: React's default escaping + CSP headers
7. **Email Validation**: Only @whitman.edu addresses allowed

## Mobile-First Design

- Breakpoints: sm:640px, md:768px, lg:1024px
- Touch targets: minimum 44x44px
- Bottom navigation on mobile
- Card-based layouts for ride listings
- Swipe gestures for future enhancement
