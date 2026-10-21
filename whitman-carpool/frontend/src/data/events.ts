// Mock Events service. Each function resolves with the shape a future
// /api/events endpoint would return, so swapping in real calls later means
// replacing this module, not the pages. Times are generated relative to when
// the app loads so "Now" and "Tonight" always have something in them.
import { CampusEvent, EventForm, EventHost, EventVenue, RsvpStatus, User } from '../types';
import { CAMPUS_VENUES, virtualVenue } from '../utils/events';

type Mini = Pick<User, 'id' | 'name' | 'avatarUrl'>;

const LOADED = new Date();
const MIN = 60_000;

/** Minutes from load time. */
const rel = (minutes: number) => new Date(LOADED.getTime() + minutes * MIN).toISOString();
/** A day offset from today at a local clock time. */
const at = (days: number, hour: number, minute = 0) =>
  new Date(LOADED.getFullYear(), LOADED.getMonth(), LOADED.getDate() + days, hour, minute).toISOString();

const campus = (name: string, room?: string): EventVenue => {
  const v = CAMPUS_VENUES.find((c) => c.name === name);
  if (!v) throw new Error(`Unknown venue ${name}`);
  return { ...v, room: room ?? null };
};

const PEOPLE: Mini[] = [
  'Maya Okafor', 'Jonah Reyes', 'Priya Natarajan', 'Eli Brandt', 'Sofia Lindqvist', 'Theo Park',
  'Ava Thompson', 'Kai Nakamura', 'Lena Fischer', 'Marcus Bell', 'Nora Haddad', 'Sam Whitaker',
].map((name, i) => ({ id: `u${i + 1}`, name, avatarUrl: null }));

const people = (...idx: number[]) => idx.map((i) => PEOPLE[i % PEOPLE.length]);

const host = (id: string, name: string, kind: EventHost['kind'] = 'CLUB'): EventHost => ({ id, name, kind, avatarUrl: null });

let seq = 0;
function make(
  e: Omit<CampusEvent, 'id' | 'createdAt' | 'myRsvp' | 'postedBy' | 'attendeesPreview'> & {
    myRsvp?: RsvpStatus | null;
    attendees?: number[];
  }
): CampusEvent {
  seq += 1;
  const { attendees = [0, 1, 2], myRsvp = null, ...rest } = e;
  return {
    ...rest,
    id: `evt_${String(seq).padStart(3, '0')}`,
    postedBy: PEOPLE[seq % PEOPLE.length],
    attendeesPreview: people(...attendees),
    myRsvp,
    createdAt: rel(-60 * 24 * ((seq % 5) + 1)),
  };
}

let store: CampusEvent[] = [
  // Happening now
  make({
    title: 'Coffeehouse open mic',
    description:
      'Sign-up sheet is by the espresso bar. Five minutes each: songs, poems, stand-up, whatever you’ve been working on. Free drip coffee until it runs out.',
    category: 'MUSIC',
    startsAt: rel(-40),
    endsAt: rel(80),
    venue: campus('Reid Campus Center', 'Coffeehouse'),
    host: host('h1', 'ASWC Coffeehouse Committee'),
    goingCount: 46,
    interestedCount: 31,
    attendees: [0, 3, 5, 7],
  }),
  make({
    title: 'Pickup ultimate',
    description: 'All levels, no cleats needed. Bring a light and a dark shirt. We play until it gets dark.',
    category: 'SPORTS',
    startsAt: rel(-25),
    endsAt: rel(65),
    venue: campus('Ankeny Field', 'South end'),
    host: host('h2', 'Sweets Ultimate'),
    goingCount: 18,
    interestedCount: 6,
    attendees: [4, 8, 9],
  }),
  make({
    title: 'Main Street gallery walk',
    description:
      'Downtown galleries stay open late with student work on the walls at three of them. Meet at the fountain on Main and 2nd and we’ll walk together.',
    category: 'ARTS',
    startsAt: rel(-60),
    endsAt: rel(60),
    venue: { name: 'Downtown Walla Walla', room: 'Main & 2nd fountain', address: 'Main St & 2nd Ave, Walla Walla, WA', lat: 46.0679, lng: -118.3389, onCampus: false },
    host: host('h3', 'Art History Club'),
    goingCount: 22,
    interestedCount: 40,
    attendees: [2, 6, 10],
  }),

  // Tonight
  make({
    title: 'Volleyball vs. Pacific Lutheran',
    description: 'Conference home game. First 100 students get a free T-shirt. Wear blue.',
    category: 'SPORTS',
    startsAt: rel(150),
    endsAt: rel(270),
    venue: campus('Sherwood Center', 'Main gym'),
    host: host('h4', 'Whitman Athletics', 'OFFICE'),
    goingCount: 134,
    interestedCount: 52,
    attendees: [1, 5, 11, 3],
  }),
  make({
    title: 'Trivia night',
    description: 'Teams of up to six. This week’s themes: 2000s pop, Washington geography, and “name that building.” 21+ for the bar side, everyone welcome on the patio.',
    category: 'SOCIAL',
    startsAt: rel(190),
    endsAt: rel(310),
    venue: { name: 'Main Street Taproom', address: '18 E Main St, Walla Walla, WA', lat: 46.0664, lng: -118.3408, onCampus: false },
    host: host('h5', 'Trivia Society'),
    goingCount: 27,
    interestedCount: 19,
    attendees: [7, 0, 9],
  }),
  make({
    title: 'Our Town — opening night',
    description: 'Thornton Wilder’s classic, staged in the round. Tickets at the door; students with ID get in for $5.',
    category: 'ARTS',
    startsAt: rel(215),
    endsAt: rel(360),
    venue: campus('Harper Joy Theatre', 'Alexander Stage'),
    host: host('h6', 'Theatre Department', 'OFFICE'),
    goingCount: 88,
    interestedCount: 64,
    capacity: 160,
    cost: 5,
    attendees: [10, 4, 2],
  }),
  make({
    title: 'Stargazing at Bennington Lake',
    description:
      'Clear skies forecast. We’ll set up three telescopes on the dam: Saturn, the Andromeda galaxy, and whatever else is up. Dress warm; it’s colder by the water.',
    category: 'OUTDOORS',
    startsAt: rel(300),
    endsAt: rel(420),
    venue: { name: 'Bennington Lake', room: 'Dam parking lot', address: '3211 Reservoir Rd, Walla Walla, WA', lat: 46.0872, lng: -118.2702, onCampus: false },
    host: host('h7', 'Astronomy Club'),
    goingCount: 15,
    interestedCount: 33,
    myRsvp: 'INTERESTED',
    attendees: [8, 3],
  }),

  // This week
  make({
    title: 'Résumé review lunch',
    description: 'Bring a printed copy. Advisers and alumni volunteers do 15-minute reviews. Lunch from the Reid kitchen while it lasts.',
    category: 'CAREER',
    startsAt: at(1, 12),
    endsAt: at(1, 13, 30),
    venue: campus('Memorial Building', 'Room 210'),
    host: host('h8', 'Career & Community Engagement Center', 'OFFICE'),
    goingCount: 39,
    interestedCount: 12,
    capacity: 60,
    attendees: [11, 6],
  }),
  make({
    title: 'Visiting writer reading',
    description: 'A reading from a new short story collection set in the Palouse, followed by Q&A and a book signing.',
    category: 'TALK',
    startsAt: at(1, 19, 30),
    endsAt: at(1, 21),
    venue: campus('Olin Hall', 'Room 130'),
    host: host('h9', 'English Department', 'OFFICE'),
    goingCount: 41,
    interestedCount: 27,
    attendees: [2, 10, 0],
  }),
  make({
    title: 'Study abroad info session',
    description: 'Returning students talk through applying, budgeting, and what they wish they’d known. Cameras optional; questions in the chat welcome.',
    category: 'TALK',
    startsAt: at(2, 16),
    endsAt: at(2, 17),
    venue: virtualVenue('Zoom', 'https://zoom.us/j/0000000000'),
    host: host('h20', 'Off-Campus Studies', 'OFFICE'),
    goingCount: 17,
    interestedCount: 23,
    attendees: [6, 11],
  }),
  make({
    title: 'KWCW basement show',
    description: 'Three student bands and a DJ set to close. Earplugs at the door.',
    category: 'MUSIC',
    startsAt: at(2, 20),
    endsAt: at(2, 23, 30),
    venue: campus('Reid Campus Center', 'Basement'),
    host: host('h10', 'KWCW 90.5 FM'),
    goingCount: 72,
    interestedCount: 58,
    attendees: [5, 7, 9, 1],
  }),
  make({
    title: 'Dumpling night',
    description: 'Learn to fold three kinds of dumplings, then eat them. Vegetarian and pork fillings. Sign up so we buy enough wrappers.',
    category: 'FOOD',
    startsAt: at(3, 18),
    endsAt: at(3, 20),
    venue: campus('Reid Campus Center', 'Ballroom'),
    host: host('h11', 'Asian Student Union'),
    goingCount: 54,
    interestedCount: 20,
    capacity: 80,
    attendees: [3, 4, 6],
  }),
  make({
    title: 'Sunset walk at Whitman Mission',
    description: 'An easy two-mile loop around the historic site and up to the memorial shaft for the view. About 15 minutes west of town.',
    category: 'OUTDOORS',
    startsAt: at(3, 17, 30),
    endsAt: at(3, 19, 30),
    venue: { name: 'Whitman Mission National Historic Site', address: '328 Whitman Mission Rd, Walla Walla, WA', lat: 46.0422, lng: -118.4638, onCampus: false },
    host: host('h12', 'Whitman Outdoor Program', 'OFFICE'),
    goingCount: 12,
    interestedCount: 21,
    capacity: 24,
    attendees: [9, 11],
  }),
  make({
    title: 'Farmers market run',
    description: 'Last few weeks of the season. We’ll walk down together from Reid at 9:45. Bring a tote.',
    category: 'FOOD',
    startsAt: at(4, 10),
    endsAt: at(4, 12),
    venue: { name: 'Walla Walla Farmers Market', address: 'Main St & 4th Ave, Walla Walla, WA', lat: 46.0663, lng: -118.3376, onCampus: false },
    host: host('h13', 'Food Justice Club'),
    goingCount: 19,
    interestedCount: 25,
    attendees: [0, 8],
  }),
  make({
    title: 'Tri-City Americans hockey night',
    description: 'Group tickets in the student section. Kennewick is about an hour away, so we’re organizing rides. Tickets $18 through the club.',
    category: 'SPORTS',
    startsAt: at(5, 19, 5),
    endsAt: at(5, 21, 30),
    venue: { name: 'Toyota Center', address: '7000 W Grandridge Blvd, Kennewick, WA', lat: 46.2213, lng: -119.1622, onCampus: false },
    host: host('h14', 'Sam Whitaker', 'STUDENT'),
    goingCount: 23,
    interestedCount: 17,
    capacity: 30,
    cost: 18,
    myRsvp: 'GOING',
    attendees: [11, 1, 7],
  }),
  make({
    title: 'Symphony open rehearsal',
    description: 'Sit in on the Walla Walla Symphony’s dress rehearsal. Come and go as you like.',
    category: 'MUSIC',
    startsAt: at(6, 16),
    endsAt: at(6, 18),
    venue: campus('Cordiner Hall'),
    host: host('h15', 'Music Department', 'OFFICE'),
    goingCount: 31,
    interestedCount: 44,
    attendees: [10, 2],
  }),

  // Later
  make({
    title: 'Fall contra dance',
    description: 'Live fiddle band, every dance taught. No partner or experience needed. Wear shoes you can spin in.',
    category: 'SOCIAL',
    startsAt: at(10, 19),
    endsAt: at(10, 22),
    venue: campus('Reid Campus Center', 'Ballroom'),
    host: host('h16', 'Contra Dance Club'),
    goingCount: 38,
    interestedCount: 61,
    attendees: [4, 6, 0],
  }),
  make({
    title: 'Mill Creek trail work day',
    description: 'Help clear brush along the upper Mill Creek trail with the land trust. Gloves and tools provided; bring water and lunch.',
    category: 'OUTDOORS',
    startsAt: at(13, 9),
    endsAt: at(13, 15),
    venue: { name: 'Mill Creek trailhead', address: 'Mill Creek Rd, Walla Walla, WA', lat: 46.0352, lng: -118.1803, onCampus: false },
    host: host('h17', 'Environmental Club'),
    goingCount: 9,
    interestedCount: 14,
    capacity: 20,
    attendees: [8, 9],
  }),
  make({
    title: 'WhitHacks kickoff',
    description: 'A 24-hour hackathon for every major. Kickoff, team matching, and pizza. Beginners very welcome.',
    category: 'CAREER',
    startsAt: at(18, 18, 30),
    endsAt: at(18, 21),
    venue: campus('Olin Hall', 'Atrium'),
    host: host('h18', 'WhitHacks'),
    goingCount: 47,
    interestedCount: 36,
    capacity: 120,
    attendees: [5, 3, 1],
  }),
  make({
    title: 'Fall dance concert',
    description: 'New choreography from students and faculty, plus a guest piece. Two nights only.',
    category: 'ARTS',
    startsAt: at(24, 19, 30),
    endsAt: at(24, 21, 30),
    venue: campus('Cordiner Hall'),
    host: host('h19', 'Dance Department', 'OFFICE'),
    goingCount: 26,
    interestedCount: 49,
    cost: 8,
    attendees: [2, 10],
  }),
];

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const delay = (ms = 280) => new Promise((r) => setTimeout(r, ms));

function find(id: string): CampusEvent {
  const event = store.find((e) => e.id === id);
  if (!event) throw new Error('That event isn’t listed anymore.');
  return event;
}

export const eventsApi = {
  /** GET /api/events: upcoming and live events, soonest first. */
  async getEvents(): Promise<{ events: CampusEvent[] }> {
    await delay();
    const now = Date.now();
    const events = store
      .filter((e) => new Date(e.endsAt).getTime() > now)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return { events: clone(events) };
  },

  /** GET /api/events/:id */
  async getEvent(id: string): Promise<{ event: CampusEvent }> {
    await delay(200);
    return { event: clone(find(id)) };
  },

  /** PUT /api/events/:id/rsvp with { status }, or null to clear. */
  async rsvp(id: string, status: RsvpStatus | null, me: Mini): Promise<{ event: CampusEvent }> {
    await delay(180);
    const event = find(id);
    if (event.myRsvp === 'GOING') event.goingCount -= 1;
    if (event.myRsvp === 'INTERESTED') event.interestedCount -= 1;
    if (status === 'GOING') {
      if (event.capacity && event.goingCount >= event.capacity) throw new Error('This event is full.');
      event.goingCount += 1;
    }
    if (status === 'INTERESTED') event.interestedCount += 1;
    event.myRsvp = status;
    event.attendeesPreview = event.attendeesPreview.filter((p) => p.id !== me.id);
    if (status === 'GOING') event.attendeesPreview.unshift(me);
    return { event: clone(event) };
  },

  /** POST /api/events */
  async createEvent(form: EventForm, me: Mini): Promise<{ event: CampusEvent }> {
    await delay(400);
    seq += 1;
    const event: CampusEvent = {
      id: `evt_${String(seq).padStart(3, '0')}`,
      title: form.title,
      description: form.description,
      category: form.category,
      startsAt: form.startsAt,
      endsAt: form.endsAt,
      venue: form.venue,
      host: form.hostName
        ? host(`h_${seq}`, form.hostName)
        : { id: me.id, name: me.name, kind: 'STUDENT', avatarUrl: me.avatarUrl },
      postedBy: me,
      goingCount: 1,
      interestedCount: 0,
      capacity: form.capacity ?? null,
      cost: form.cost ?? null,
      attendeesPreview: [me],
      myRsvp: 'GOING',
      createdAt: new Date().toISOString(),
    };
    store = [...store, event];
    return { event: clone(event) };
  },
};
