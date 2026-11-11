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
  emailNotifications?: boolean;
  timeZone?: string | null; // IANA zone the member confirmed; null until they do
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
  timeZone?: string; // IANA zone departureTime is in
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
  fulfilledByRide?: Pick<Ride, 'id' | 'origin' | 'destination' | 'departureDate' | 'departureTime' | 'timeZone'> | null;
  offers?: RideOffer[];
}

export type OfferStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN';

// A driver offering one of their rides to a request
export interface RideOffer {
  id: string;
  requestId: string;
  rideId: string;
  driverId: string;
  status: OfferStatus;
  createdAt: string;
  ride: Pick<Ride, 'id' | 'origin' | 'destination' | 'departureDate' | 'departureTime' | 'timeZone'> & { availableSeats?: number };
  driver?: Pick<User, 'id' | 'name' | 'isVerified' | 'avatarUrl'>;
  request?: Pick<RideRequest, 'id' | 'origin' | 'destination' | 'preferredDate'> & {
    requester: Pick<User, 'id' | 'name' | 'isVerified' | 'avatarUrl'>;
  };
}

// Inbox threads
export type ConversationSubject = 'RIDE' | 'HOUSING' | 'MARKET' | 'LOST_FOUND';
export type ChatPerson = Pick<User, 'id' | 'name' | 'avatarUrl' | 'isVerified'>;

export interface ChatMessage {
  id: string;
  senderId: string;
  body: string;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  subjectType: ConversationSubject;
  subjectId: string;
  subjectTitle: string;
  link: string;
  isOwner: boolean;
  other: ChatPerson;
  lastMessage: Omit<ChatMessage, 'id'> | null;
  lastMessageAt: string | null;
  unread: boolean;
}

export type ConversationDetail = Omit<ConversationSummary, 'lastMessage' | 'lastMessageAt' | 'unread'>;

export interface Notification {
  id: string;
  type: string;
  message: string;
  link: string;
  readAt: string | null;
  createdAt: string;
}

// Housing types
export type HousingType = 'ROOM' | 'SUBLET' | 'ROOMMATE_WANTED';
export type HousingStatus = 'ACTIVE' | 'FILLED' | 'CANCELLED' | 'REMOVED';
export type InquiryStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED';

export type Person = Pick<User, 'id' | 'name' | 'classYear' | 'major' | 'pronouns' | 'isVerified' | 'avatarUrl'> & {
  phone?: string | null;
  email?: string | null;
};
type HousingPerson = Person;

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
  /** Center of a ~300 m grid cell around the place; public, for the map. */
  area?: { lat: number; lng: number } | null;
  distanceMiles?: number | null;
  availableFrom: string;
  availableTo?: string | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  roomsAvailable: number;
  furnished: boolean;
  petsAllowed: boolean;
  /** Blob URLs; the first is the cover. */
  photoUrls: string[];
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
  photoUrls: string[];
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

// Marketplace types
export type ItemCategory =
  | 'TEXTBOOKS'
  | 'FURNITURE'
  | 'ELECTRONICS'
  | 'BIKES'
  | 'CLOTHING'
  | 'KITCHEN'
  | 'DORM'
  | 'SPORTS_OUTDOORS'
  | 'TICKETS'
  | 'OTHER';
export type ItemCondition = 'NEW' | 'LIKE_NEW' | 'GOOD' | 'FAIR' | 'FOR_PARTS';
export type ItemStatus = 'ACTIVE' | 'RESERVED' | 'SOLD' | 'CANCELLED' | 'REMOVED';

export interface Item {
  id: string;
  sellerId: string;
  title: string;
  description: string;
  category: ItemCategory;
  condition: ItemCondition;
  /** Whole dollars; 0 means free. */
  price: number;
  negotiable: boolean;
  courseCode?: string | null;
  /** The first is the cover. */
  photoUrls: string[];
  pickupArea?: string | null;
  canDeliver: boolean;
  status: ItemStatus;
  createdAt: string;
  seller: Person;
  /** Unrenewed for 60 days; on details and My marketplace. */
  expired?: boolean;
  isOwner?: boolean;
  userOffer?: Pick<Offer, 'id' | 'status' | 'message' | 'offeredPrice' | 'createdAt'> | null;
  /** Seller only. */
  offers?: Offer[];
}

export interface Offer {
  id: string;
  itemId: string;
  buyerId: string;
  message: string;
  /** Null means the asking price. */
  offeredPrice: number | null;
  status: InquiryStatus;
  createdAt: string;
  buyer?: Person;
  item?: Item;
}

export interface ItemForm {
  title: string;
  description: string;
  category: ItemCategory;
  condition: ItemCondition;
  price: number;
  negotiable: boolean;
  courseCode?: string | null;
  photoUrls: string[];
  pickupArea?: string | null;
  canDeliver: boolean;
}

export interface MarketplaceFilters {
  category?: string;
  q?: string;
  minPrice?: string;
  maxPrice?: string;
  free?: string;
  condition?: string;
  sort?: string;
}

// Lost & found types
export type LostFoundKind = 'LOST' | 'FOUND';
export type LostFoundCategory =
  | 'KEYS'
  | 'WALLET_ID'
  | 'PHONE'
  | 'ELECTRONICS'
  | 'BAGS'
  | 'CLOTHING'
  | 'BOTTLES'
  | 'JEWELRY'
  | 'BOOKS'
  | 'OTHER';
export type LostFoundStatus = 'ACTIVE' | 'RESOLVED' | 'CANCELLED' | 'REMOVED';

export interface LostFoundPost {
  id: string;
  posterId: string;
  kind: LostFoundKind;
  title: string;
  description: string;
  category: LostFoundCategory;
  location?: string | null;
  /** The day it was lost or found. */
  happenedOn: string;
  /** The first is the cover. */
  photoUrls: string[];
  status: LostFoundStatus;
  resolvedAt?: string | null;
  createdAt: string;
  poster: Person;
  /** Unrenewed for 60 days; on details and My lost & found. */
  expired?: boolean;
  isOwner?: boolean;
}

export interface LostFoundForm {
  kind: LostFoundKind;
  title: string;
  description: string;
  category: LostFoundCategory;
  location?: string | null;
  /** "YYYY-MM-DD" */
  happenedOn: string;
  photoUrls: string[];
}

export interface LostFoundFilters {
  kind?: string;
  category?: string;
  q?: string;
}

// Events types
// Shaped like a future /api/events response; served from data/events.ts for now.
export type EventCategory = 'MUSIC' | 'TALK' | 'SPORTS' | 'SOCIAL' | 'ARTS' | 'OUTDOORS' | 'FOOD' | 'CAREER';
export type RsvpStatus = 'GOING' | 'INTERESTED';

export interface EventVenue {
  name: string;
  /** Room or spot inside the venue, e.g. "Room 208" or "North lawn". */
  room?: string | null;
  /** Street address, for off-campus venues and ride handoff. */
  address?: string | null;
  lat: number;
  lng: number;
  onCampus: boolean;
  /** Held online; there's nowhere to go, so no pin, directions, or rides. */
  virtual?: boolean;
  /** Join link for a virtual event (Zoom, Meet, a stream). */
  link?: string | null;
}

export interface EventHost {
  id: string;
  name: string;
  kind: 'CLUB' | 'OFFICE' | 'STUDENT';
  avatarUrl?: string | null;
}

export interface CampusEvent {
  id: string;
  title: string;
  description: string;
  category: EventCategory;
  /** ISO timestamps. */
  startsAt: string;
  endsAt: string;
  venue: EventVenue;
  host: EventHost;
  /** The student who posted it. */
  postedBy: Pick<User, 'id' | 'name' | 'avatarUrl'>;
  goingCount: number;
  interestedCount: number;
  /** Null when there's no cap. */
  capacity?: number | null;
  /** Whole dollars; null or 0 means free. */
  cost?: number | null;
  /** A few people going, for the avatar stack. */
  attendeesPreview: Pick<User, 'id' | 'name' | 'avatarUrl'>[];
  /** The signed-in student's RSVP. */
  myRsvp: RsvpStatus | null;
  createdAt: string;
}

export interface EventForm {
  title: string;
  description: string;
  category: EventCategory;
  startsAt: string;
  endsAt: string;
  venue: EventVenue;
  hostName?: string;
  capacity?: number | null;
  cost?: number | null;
}

// Form types
export interface CreateRideForm {
  origin: string;
  destination: string;
  departureDate: string;
  departureTime: string;
  timeZone?: string;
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
    totalItems: number;
    activeItems: number;
    soldItems: number;
    totalOffers: number;
    totalLostFound: number;
    activeLostFound: number;
    resolvedLostFound: number;
    pendingReports: number;
    newFeedback: number;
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

export type FeedbackKind = 'BUG' | 'IDEA' | 'QUESTION' | 'OTHER';
export type FeedbackStatus = 'NEW' | 'READ' | 'DONE';

export interface Feedback {
  id: string;
  kind: FeedbackKind;
  message: string;
  page: string | null;
  status: FeedbackStatus;
  createdAt: string;
  user: Pick<User, 'id' | 'name' | 'email'>;
}

export type ReportStatus = 'PENDING' | 'REVIEWED' | 'RESOLVED' | 'DISMISSED';

// A student report as the admin inbox sees it. Exactly one target is usually
// set; a target is null when it was deleted after the report was filed.
export interface Report {
  id: string;
  reason: string;
  description: string | null;
  status: ReportStatus;
  createdAt: string;
  reporter: Pick<User, 'id' | 'name' | 'email'>;
  reportedUser: Pick<User, 'id' | 'name' | 'email'> | null;
  reportedRide: { id: string; origin: string; destination: string; departureDate: string; status: string } | null;
  reportedListing: { id: string; title: string; type: string; status: string } | null;
  reportedItem: { id: string; title: string; category: string; status: string } | null;
  reportedPost: { id: string; title: string; kind: string; status: string } | null;
  reportedRequest: { id: string; origin: string; destination: string; preferredDate: string; status: string; requesterId: string } | null;
}

export interface AssistantTurn {
  role: 'user' | 'assistant';
  content: string;
}
