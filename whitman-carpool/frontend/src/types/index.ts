// User types
export interface User {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
  classYear?: number | null;
  major?: string | null;
  pronouns?: string | null;
  avatarUrl?: string | null;
  isVerified: boolean;
  isAdmin: boolean;
  createdAt?: string;
}

import type { RoutePoint } from '../utils/pricing';

// Ride types
export type RideStatus = 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
export type ParticipantStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'CANCELLED';
export type RequestStatus = 'OPEN' | 'FULFILLED' | 'CANCELLED';

export interface Ride {
  id: string;
  driverId: string;
  origin: string;
  destination: string;
  departureDate: string;
  departureTime: string;
  totalSeats: number;
  availableSeats: number;
  contributionAmount?: number | null;
  notes?: string | null;
  estimatedMiles?: number | null;
  minContribution?: number | null;
  originLat?: number | null;
  originLng?: number | null;
  destinationLat?: number | null;
  destinationLng?: number | null;
  /** [lng, lat] pairs; only on ride details. */
  routeGeometry?: [number, number][] | null;
  stops?: RideStop[];
  /** Origin, stops, destination with prices and open seats; only on ride details. */
  points?: RoutePoint[];
  /** When a search matched part of the route. */
  segment?: RideSegment | null;
  status: RideStatus;
  createdAt: string;
  driver: Pick<User, 'id' | 'name' | 'classYear' | 'major' | 'pronouns' | 'isVerified' | 'avatarUrl'> & {
    phone?: string | null;
  };
  confirmedSeats?: number;
  participants?: RideParticipant[];
  isDriver?: boolean;
  userParticipation?: {
    status: ParticipantStatus;
    seatsRequested: number;
    pickupStopId?: string | null;
    dropoffStopId?: string | null;
    pickupStop?: { name: string } | null;
    dropoffStop?: { name: string } | null;
    quotedPrice?: number | null;
  } | null;
}

export interface RideStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  milesFromOrigin: number;
  priceFromOrigin?: number | null;
}

export interface RideSegment {
  pickupStopId: string | null;
  dropoffStopId: string | null;
  pickupName: string;
  dropoffName: string;
  miles: number;
  price: number | null;
  seatsAvailable: number;
}

export interface RideParticipant {
  id: string;
  rideId: string;
  passengerId: string;
  seatsRequested: number;
  pickupStopId?: string | null;
  dropoffStopId?: string | null;
  pickupStop?: { name: string } | null;
  dropoffStop?: { name: string } | null;
  quotedPrice?: number | null;
  status: ParticipantStatus;
  createdAt: string;
  passenger: Pick<User, 'id' | 'name' | 'classYear' | 'pronouns' | 'isVerified' | 'avatarUrl'> & {
    phone?: string | null;
  };
}

export interface RideRequest {
  id: string;
  requesterId: string;
  origin: string;
  destination: string;
  preferredDate: string;
  flexibleDates?: string | null;
  notes?: string | null;
  status: RequestStatus;
  fulfilledByRideId?: string | null;
  createdAt: string;
  requester: Pick<User, 'id' | 'name' | 'classYear' | 'isVerified' | 'avatarUrl'>;
  fulfilledByRide?: Pick<Ride, 'id' | 'origin' | 'destination' | 'departureDate' | 'departureTime'> | null;
}

// Housing types
export type HousingType = 'ROOM' | 'SUBLET' | 'ROOMMATE_WANTED';
export type HousingStatus = 'ACTIVE' | 'FILLED' | 'CANCELLED' | 'REMOVED';
export type InquiryStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED';

type HousingPerson = Pick<User, 'id' | 'name' | 'classYear' | 'major' | 'pronouns' | 'isVerified' | 'avatarUrl'> & {
  phone?: string | null;
  email?: string | null;
};

export interface Listing {
  id: string;
  ownerId: string;
  type: HousingType;
  title: string;
  description: string;
  rentMonthly: number;
  utilitiesIncluded: boolean;
  /** Only sent to the owner and to people the owner accepted. */
  address?: string | null;
  neighborhood?: string | null;
  lat?: number | null;
  lng?: number | null;
  distanceMiles?: number | null;
  availableFrom: string;
  availableTo?: string | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  roomsAvailable: number;
  furnished: boolean;
  petsAllowed: boolean;
  status: HousingStatus;
  createdAt: string;
  owner: HousingPerson;
  /** Past its end date; on details and My listings. */
  expired?: boolean;
  isOwner?: boolean;
  userInquiry?: Pick<Inquiry, 'id' | 'status' | 'message' | 'createdAt'> | null;
  /** Owner only. */
  inquiries?: Inquiry[];
}

export interface Inquiry {
  id: string;
  listingId: string;
  inquirerId: string;
  message: string;
  status: InquiryStatus;
  createdAt: string;
  inquirer?: HousingPerson;
  listing?: Listing;
}

export interface ListingForm {
  type: HousingType;
  title: string;
  description: string;
  rentMonthly: number;
  utilitiesIncluded: boolean;
  address?: string | null;
  neighborhood?: string | null;
  lat?: number | null;
  lng?: number | null;
  availableFrom: string;
  availableTo?: string | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  roomsAvailable: number;
  furnished: boolean;
  petsAllowed: boolean;
}

export interface HousingFilters {
  view?: 'places' | 'wanted';
  type?: string;
  q?: string;
  maxRent?: string;
  moveIn?: string;
  moveOut?: string;
  furnished?: string;
  sort?: string;
}

// Form types
export interface CreateRideForm {
  origin: string;
  destination: string;
  departureDate: string;
  departureTime: string;
  totalSeats: number;
  contributionAmount?: number;
  minContribution?: number;
  notes?: string;
  estimatedMiles?: number;
  originLat?: number;
  originLng?: number;
  destinationLat?: number;
  destinationLng?: number;
  routeGeometry?: [number, number][];
  stops?: Array<{ name: string; lat: number; lng: number; milesFromOrigin: number; priceFromOrigin?: number }>;
}

export interface CreateRequestForm {
  origin: string;
  destination: string;
  preferredDate: string;
  flexibleDates?: string;
  notes?: string;
}

// Admin types
export interface AdminStats {
  overview: {
    totalUsers: number;
    totalRides: number;
    activeRides: number;
    totalRequests: number;
    totalListings: number;
    activeListings: number;
    totalInquiries: number;
    pendingReports: number;
  };
  seats: {
    totalOffered: number;
    filled: number;
    fillRate: number;
  };
  sustainability: {
    vehicleMilesSaved: number;
    co2AvoidedKg: number;
    co2AvoidedLbs: number;
    equivalentTreesPlanted: number;
  };
  topDestinations: Array<{ destination: string; count: number }>;
  peakDates: Array<{ date: string; count: number }>;
  monthlyTrends: Array<{ month: string; count: number }>;
}

// API Response types
export interface ApiError {
  error: string;
  message?: string;
  details?: Array<{ message: string; path: string[] }>;
}
