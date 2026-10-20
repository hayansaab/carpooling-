// What the duck assistant says about each page before anyone asks it anything.

export interface PageGuide {
  title: string;
  about: string;
  // Questions offered as one-tap chips.
  asks: string[];
}

const GUIDES: { match: RegExp; guide: PageGuide }[] = [
  {
    match: /^\/$/,
    guide: {
      title: 'Quack hub',
      about: 'The front door. Each tile opens a service: Rides, Housing, Marketplace, Lost & found and Events.',
      asks: ['What can I do on Quack?', 'How do I find a ride home?', 'How do I sell something?'],
    },
  },
  {
    match: /^\/rides\/[^/]+$/,
    guide: {
      title: 'Ride details',
      about: 'One trip: the route, departure time, seats left and the driver. Request a seat or message the driver from here.',
      asks: ['How do I request a seat?', 'How do I contact the driver?', 'How do I report a problem?'],
    },
  },
  {
    match: /^\/rides$/,
    guide: {
      title: 'Rides',
      about: 'Upcoming rides, soonest first. Switch to Requests to see students who still need a ride (yours are marked “Your request”), or use Filters to search by place and date.',
      asks: ['How do I offer a ride?', 'How do I get a seat?', 'What are ride requests?'],
    },
  },
  {
    match: /^\/post-ride$/,
    guide: {
      title: 'Offer a ride',
      about: 'Post your trip so students heading the same way can request a seat. Pick suggested places so Quack can map the route and stops.',
      asks: ['Can I add stops along the way?', 'What should I charge?', 'Where do I see my posted rides?'],
    },
  },
  {
    match: /^\/my-rides$/,
    guide: {
      title: 'My rides',
      about: 'Trips you’re driving, seats you’ve requested, and your ride requests. Accepting a driver’s offer gives you a confirmed seat that shows under Riding.',
      asks: ['How do I cancel a ride?', 'How do I accept a ride offer?', 'How do I post a ride request?'],
    },
  },
  {
    match: /^\/housing\/(new|[^/]+\/edit)$/,
    guide: {
      title: 'Housing post',
      about: 'List a room or sublet, or say what you’re looking for. Photos help a lot.',
      asks: ['What should I include in a listing?', 'Who can see my post?', 'How do I edit it later?'],
    },
  },
  {
    match: /^\/housing\/mine$/,
    guide: {
      title: 'My housing',
      about: 'Places you’ve listed, places you’ve asked about, and what you’re looking for.',
      asks: ['How do I take my listing down?', 'Where are replies to my inquiry?', 'How do I post a wanted ad?'],
    },
  },
  {
    match: /^\/housing\/[^/]+$/,
    guide: {
      title: 'Housing listing',
      about: 'One place to live: the details, photos and who posted it. Ask about it or message the host.',
      asks: ['How do I ask about this place?', 'How do I message the host?', 'How do I report a listing?'],
    },
  },
  {
    match: /^\/housing$/,
    guide: {
      title: 'Housing',
      about: 'Rooms and sublets from Whitman students, plus students looking for a place. There’s a map too.',
      asks: ['How do I list a place?', 'How do I find a roommate?', 'How do I contact a host?'],
    },
  },
  {
    match: /^\/marketplace\/(new|[^/]+\/edit)$/,
    guide: {
      title: 'Sell something',
      about: 'Post an item with photos, a price and its condition. Tick “Giving it away for free” to give it away.',
      asks: ['How do offers work?', 'Can I give something away?', 'How do I mark it sold?'],
    },
  },
  {
    match: /^\/marketplace\/mine$/,
    guide: {
      title: 'My marketplace',
      about: 'What you’re selling, offers you’ve made, and what’s sold.',
      asks: ['How do I accept an offer?', 'How do I mark something sold?', 'How do I edit an item?'],
    },
  },
  {
    match: /^\/marketplace\/[^/]+$/,
    guide: {
      title: 'Marketplace item',
      about: 'One item for sale. Make an offer or message the seller.',
      asks: ['How do I make an offer?', 'How do I message the seller?', 'How do I report an item?'],
    },
  },
  {
    match: /^\/marketplace$/,
    guide: {
      title: 'Marketplace',
      about: 'Textbooks, furniture, bikes and more from Whitman students. Search, filter and sort to narrow it down.',
      asks: ['How do I sell something?', 'How do offers work?', 'How do I find free stuff?'],
    },
  },
  {
    match: /^\/lost-found\/(new|[^/]+\/edit)$/,
    guide: {
      title: 'Lost & found post',
      about: 'Post something you lost or found, with where and when, so it can find its way home.',
      asks: ['What details should I add?', 'How do I mark it resolved?', 'Who can see my post?'],
    },
  },
  {
    match: /^\/lost-found\/mine$/,
    guide: {
      title: 'My lost & found',
      about: 'Things you’ve lost or found, and what’s been sorted out.',
      asks: ['How do I mark a post resolved?', 'How do I edit a post?', 'How do I post something new?'],
    },
  },
  {
    match: /^\/lost-found\/[^/]+$/,
    guide: {
      title: 'Lost & found post',
      about: 'One lost or found item. Message the poster if it’s yours or you’ve seen it.',
      asks: ['How do I contact the poster?', 'What if this is mine?', 'How do I report a post?'],
    },
  },
  {
    match: /^\/lost-found$/,
    guide: {
      title: 'Lost & Found',
      about: 'Lost something on campus, or found something that isn’t yours? Browse by category or post it.',
      asks: ['I lost something, what do I do?', 'I found something, what do I do?', 'How do I filter by category?'],
    },
  },
  {
    match: /^\/events\/going$/,
    guide: {
      title: 'My events',
      about: 'Events you’re going to and events you’ve starred.',
      asks: ['How do I RSVP?', 'How do I un-star an event?', 'Where do I find more events?'],
    },
  },
  {
    match: /^\/events\/[^/]+$/,
    guide: {
      title: 'Event details',
      about: 'When and where an event is, who’s hosting and who’s going.',
      asks: ['How do I RSVP?', 'Can I get a ride to this?', 'How do I save it for later?'],
    },
  },
  {
    match: /^\/events$/,
    guide: {
      title: 'Events',
      about: 'What’s happening on campus and around Walla Walla, including what’s on right now. Events is still a preview, so RSVPs reset when the page reloads.',
      asks: ['What’s happening tonight?', 'How do I RSVP?', 'What does starring do?'],
    },
  },
  {
    match: /^\/inbox/,
    guide: {
      title: 'Inbox',
      about: 'Your conversations with drivers, hosts, sellers and posters.',
      asks: ['How do I start a conversation?', 'Where do new messages show up?', 'Will I get emails about messages?'],
    },
  },
  {
    match: /^\/profile$/,
    guide: {
      title: 'Profile',
      about: 'What other students see on your rides, listings and posts. Your email notification setting lives here too.',
      asks: ['How do I change my photo?', 'Who can see my phone number?', 'How do I turn off emails?'],
    },
  },
  {
    match: /^\/admin$/,
    guide: {
      title: 'Admin dashboard',
      about: 'Platform activity, reports from students, sustainability impact, and feedback students sent through me.',
      asks: ['How do I handle a report?', 'How is CO₂ saved calculated?', 'Where is student feedback?'],
    },
  },
];

const FALLBACK: PageGuide = {
  title: 'Quack',
  about: 'Rides, housing, a marketplace, lost & found and events for Whitman students.',
  asks: ['What can I do on Quack?', 'How do I get around?', 'How do I message someone?'],
};

export function pageGuide(pathname: string): PageGuide {
  return GUIDES.find((g) => g.match.test(pathname))?.guide ?? FALLBACK;
}
