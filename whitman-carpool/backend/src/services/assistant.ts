import Anthropic from '@anthropic-ai/sdk';

// Knowledge and model calls for the duck assistant. Answers come from Claude
// through the Anthropic API when ANTHROPIC_API_KEY is set, and from the
// built-in FAQ below when it isn't, so the duck always has something to say.

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantReply {
  reply: string;
  // Set when the model filed feedback for the user.
  feedback?: { kind: FeedbackKindName; message: string };
  source: 'ai' | 'faq';
}

export type FeedbackKindName = 'BUG' | 'IDEA' | 'QUESTION' | 'OTHER';

export const MAX_QUESTION_WORDS = 100;
const MAX_REPLY_WORDS = 250;

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';
// Haiku has no server-side refusal fallback; the others take the default route.
const USES_FALLBACKS = !MODEL.startsWith('claude-haiku');

// Pasting into a dashboard or CLI prompt can leave spaces, newlines or quotes around the key.
const API_KEY = process.env.ANTHROPIC_API_KEY?.trim().replace(/^['"]|['"]$/g, '').trim();

let client: Anthropic | null = null;
function anthropic(): Anthropic | null {
  if (!API_KEY) return null;
  client ??= new Anthropic({ apiKey: API_KEY, timeout: 25_000, maxRetries: 1 });
  return client;
}

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function capWords(text: string, max: number): string {
  const words = text.trim().split(/(\s+)/);
  // split keeps the whitespace, so every other entry is a word
  if (Math.ceil(words.length / 2) <= max) return text.trim();
  return words.slice(0, max * 2 - 1).join('').replace(/[,;:]$/, '') + '…';
}

const SITE_GUIDE = `
Quack is a website for Whitman College students (Walla Walla, WA) with five services: Rides (carpooling), Housing, Marketplace, Lost & found and Events. Everything needs a signed-in account.

ACCOUNTS AND SIGNING IN

Sign up (/register)
1. Press "Create an account" on the sign-in page. Enter Full name (at least 2 characters), Whitman email and a Password (at least 8 characters).
2. Only addresses ending in @whitman.edu work. Capital letters and spaces before or after the email don't matter ("Jane@Whitman.edu" works). Other addresses are rejected with "Validation failed".
3. Quack emails a 6-digit code. Enter it and press "Verify and continue". Codes expire after 10 minutes.
4. On "Set up your profile" (/welcome), upload a profile photo (required), check your name, and optionally add class year, pronouns, major and phone, then press "Continue". Nothing else on Quack opens until you have a photo.

Signing in (/login)
- Use your Whitman email and password. Capital letters and spaces before or after the email don't matter, here or anywhere else you type it (sign-up, verifying, forgot and reset password), and that includes older accounts.
- If the account was never verified, signing in emails a code and shows "Check your email". Enter it and press "Verify and sign in".
- No code arrived: check spam, wait a minute, then press "Back to sign in" and sign in again to resend. While the last code still has a few minutes left, the same code is sent again. Up to 5 code emails go out per hour.
- Common errors: "Invalid email or password" (wrong password, or a misspelled email); "Email already registered" (an account with that email already exists, even if its capitals differ; sign in or reset the password instead); "Too many sign-in attempts" (10 tries per 15 minutes; wait or reset the password); "Invalid verification code" (a wrong code; check the latest email and try again); "Too many incorrect codes. Sign in again to get a new code." (5 wrong guesses); "Verification code expired" (sign in again for a new one).
- "Too many attempts. Please wait a few minutes and try again." means too many codes were checked: 10 per hour per email (verification and reset codes count together), or 60 per 15 minutes from one network.
- If the code email fails to send, sign-up shows "Your account was created, but we couldn't send the verification email. Please try signing in again in a few minutes." and sign-in shows "We couldn't send your verification email. Please try again in a few minutes." The account is kept; just sign in again later.
- Sign-ins last about a week. After that you simply find yourself signed out when you open Quack; sign in again. "Your session has ended. Please sign in again." appears when your password was reset (that signs out every device) or the account isn't verified yet.

Forgot password (/forgot-password)
1. Press "Forgot password?" on the sign-in page, enter your email and press "Send reset code".
2. Enter the 6-digit code (valid 10 minutes), a new password (8+ characters) twice, and press "Reset password". You're signed in, and every other device is signed out. This also verifies an account that was never verified.
3. "Use a different email or resend code" goes back to step 1. The same 5-emails-per-hour limit applies.
- Reset errors: "Invalid reset code" (wrong code), "Reset code expired" (request a new one), "Too many incorrect codes. Request a new reset code." (5 wrong guesses). The "Too many attempts" limit above applies here too.
- There is no other way to change your password, change your email address or delete your account on the site. Offer to pass those on to the admins.

GETTING AROUND
- The menu button (three lines) at the top left opens the services menu: Rides, Housing, Marketplace, Lost & found, Events. The Quack logo goes back to the hub (/), which has a tile for each service.
- Each service has two tabs: Rides has Home and My rides; Housing, Marketplace and Lost & found have Browse and a "My" page; Events has What's happening and My events. On a computer they sit in the top bar; on a phone, in a bar along the bottom.
- Top right: Inbox (speech bubble, red badge for unread conversations), the bell (notifications), the sun/moon light-dark toggle, and the account menu (Profile, Admin dashboard for admins, Sign out).
- Pages that post things open a side panel next to the list (on a phone it opens above the list). "Hide side panel" closes it.

PROFILE (/profile)
- Shows your photo, name, email and "Verified Whitman account" badge. Press "Edit profile" to change Full name, Phone, Class year (2025 to 2030), Major and Pronouns, then "Save changes". "Change photo" saves the new photo right away. Your email can't be changed.
- Any photo your browser can open works (JPEG, PNG, and usually HEIC from iPhones); Quack converts it and crops it to a square. If the browser can't read it you'll see "That file couldn't be read as a photo. Try a JPEG or PNG." Changing the photo more than 20 times an hour is blocked for a while.
- Phone is optional, up to 20 characters. It's shown only to your confirmed ride partners, and to drivers you've requested a seat from. It's also shared with the poster as soon as you send a housing inquiry. A marketplace offer doesn't share it; the seller sees your phone and email only after accepting your offer.
- "Email me about activity" is a switch below the profile card that saves instantly. Its description reads "Seat requests, marketplace offers, housing inquiries, and answers to yours. You'll always see them in the app too." It controls every activity email: ride notifications and all marketplace and housing emails (new offer, new inquiry, accepted, and declined or closed). With it off, check the app instead. New Inbox messages never send an email or a bell notification; they only show in the Inbox.

RIDES / CARPOOL (/rides)

Browsing
- Home shows upcoming rides grouped by day, soonest first. The "Rides" / "Requests" toggle switches to ride requests (students who still need a ride).
- "Filters" has Leaving from, Where to?, Leaving after and Leaving before; press "Search" to apply and "Clear" to reset. Place names match any part of the name, and a ride matches if any stop along its route matches, so a search for Pasco can find a Walla Walla to Seattle ride that stops there. The card then shows just that stretch, its price and its seats.
- Rides disappear from the list after their departure day. Rides that left before yesterday are then deleted for good, along with their seat requests, so they also vanish from My rides (rides someone reported are kept for the admins). Any ride request matched to a deleted ride goes back to Open.
- On the Requests view, Where to? and the dates filter the same way, and Leaving from matches any part of the request's starting place. Requests have no stops, so there's no matching along a route. Requests whose date has passed stay listed until the requester deletes them.

Offering a ride
1. On Home with "Rides" selected, press "Add ride" (or open /post-ride, or "Offer a ride" in My rides).
2. Route: Leaving from (starts as Whitman College) and Going to. Pick a suggestion so Quack can map the best route; otherwise press "find a route for what you typed".
3. When: Date (today or later) and Departure time, both required.
4. Seats and cost: Seats to offer (1 to 65, required). Total trip cost (optional) is what the whole trip costs the driver, like gas; it's split evenly across the seats offered, so $300 with 3 seats is $100 per person for the whole trip. Every price on a ride is per person and an estimate that assumes every seat is filled. Minimum per person for shorter trips (optional) is the least anyone riding part of the way pays; it can't be more than the full per-person share. It only appears once the route has stops and a suggested contribution is filled in.
5. Stops along the way: once a route is found, towns on it are listed and those with 30,000+ people start ticked. Tick the towns where riders may get on or off. Each stop's price is per person: a share of the full per-person amount by distance unless you type one. Prices must not go down from one stop to the next and can't exceed the full trip.
6. Notes for passengers (optional, up to 500 characters), then "Post ride".
- Rides can't be edited after posting. To change one, cancel it and post a new one.

Getting a seat
1. Open a ride and look at "Want a seat?". If the ride has stops, choose "Get on at" and "Get off at"; the box shows Your contribution, per person, and Seats open for that stretch.
2. Press "Request a seat". It's always one seat, and the driver must accept.
3. The panel then says "Waiting for the driver", "Your seat is confirmed" or "Request not accepted". You get a notification either way.
- "Cancel my request" works while pending or confirmed and tells the driver. A declined request can't be sent again for that ride.
- You can't request a seat on your own ride, request twice, or request on a full or cancelled ride ("Not enough seats available", "Ride is no longer active").
- If the ride is full, the page says "This ride is full" with a "Request a ride" button.

For drivers
- On your ride's page, "Your passengers" lists "Waiting for you" requests with Accept and Decline, then Confirmed passengers. You can see requesters' phone numbers.
- "Cancel this ride" (bottom of the ride page) cancels it for good. Everyone with a seat or seat request is notified, and requests matched to it go back to Open.
- Phone numbers: the driver's phone is shown only to confirmed passengers. Confirmed passengers and the driver see each other's numbers ("Call" buttons).

Ride requests (Home, "Requests" view)
- To post one: switch to Requests, press "Request a ride", fill in Leaving from (starts as Whitman College), Going to, Preferred date (required), optional Flexibility (e.g. "Friday or Saturday works") and Notes, then "Post request". Requests can't be edited; delete and repost.
- Drivers press "Offer a ride" on a request card. This opens the ride form filled in with the request's trip. Posting it creates a new ride and sends the offer, but only if the route covers the requester's start and end. Otherwise Quack warns (for example "isn't on your way") and "Post anyway" posts the ride without an offer. Offering means posting a ride: an existing ride can't be offered from the site.
- Your own requests show a "Your request" badge instead of "Offer a ride", and the offer form refuses them ("This is your own ride request, so you can't offer a ride on it.").
- An offer is refused if the ride has no free seat for the whole trip ("This ride is already full") or the requester already has a seat on it ("They already have a seat on this ride"). If the ride posted but the offer wasn't sent, the form says "Your ride was posted, but the offer to [name] wasn't sent: [reason]. You can still view and manage the ride." Press "View your ride"; the ride stays posted.
- The requester sees offers under My rides, Requests tab ("offer to review"). "Accept" makes you a confirmed passenger right away: one seat for the full route at the full suggested contribution. The driver's contact details appear on the ride and it shows in your Riding tab. It also marks the request Matched and turns down other offers. "Decline" keeps it open.
- Accepting fails with "That ride has already filled up" (no free seat for the whole trip), "That ride is no longer active" (cancelled or already departed) or "You already have a seat on this ride".
- A matched request has "View matched ride" and "Reopen request" (gives up your seat, puts the request back on the board and tells the driver).
- Cancelling a seat you got by accepting an offer (with "Cancel my request" on the ride) also puts your ride request back on the board as Open.
- "Delete request" removes it, gives up the seat if it was matched, and tells any matched or offering drivers.
- Drivers see their unanswered offers in My rides, Driving tab under "Offers waiting on an answer", with "Withdraw".

My rides (/my-rides)
- Driving: rides you posted, with how many requests are waiting and confirmed. Riding: rides you asked to join, with your stretch, price and status (Pending, Confirmed, Declined). Requests: your ride requests (Open or Matched) and offers from drivers.

HOUSING (/housing)
- Two views, switched with the "Places" and "Looking" buttons: Places to live (rooms and sublets, with a map; on phones a List/Map switch) and Looking for housing (students who need a room or roommate).
- Filters: Search, Type (Rooms and sublets / Rooms / Sublets), Max rent (or Budget up to), Move in by, Stay through, Sort by (Newest, Lowest rent, Closest to campus, Move-in date).

Listing a place
1. In Places press "List a place" (or open /housing/new). Choose Room (a room in a shared place, lease or open-ended) or Sublet (your place for a set stretch).
2. Required: Title (5 to 100 characters), Available from, Monthly rent per person (whole dollars, up to 10,000; 0 allowed) and Description (20 to 3,000 characters). Sublets also need an end date ("Until"; optional for rooms); the end must be after the start and not in the past.
3. Optional: Address, Area, rooms open, bedrooms, bathrooms, Utilities included, Furnished, Pets OK, and up to 8 photos (the first is the cover; avoid showing the house number).
4. Press "Post listing".
- Privacy: the exact address is shown only to you and people you accept. Others see the Area you typed, distance to campus and a rough spot on the map.

Looking for a place
- In Looking press "Post a request". Fill in a title, optional "Where you'd like to live", "Move in by", an optional "Through" date, "Monthly budget" and a description about yourself. These posts have no photos or address.

Inquiries
- On a listing, write a message (10 to 1,000 characters) under "Interested?" and press "Send message". On a "Looking" post the box says "Have a place for [name]?". Your phone and Whitman email go to the poster straight away.
- The poster is emailed (if their email switch is on) and sees it under Inquiries on the listing and in My housing ("Review N new"). Accept shares the poster's contact details and exact address with you and emails you; Decline is final and also emails you.
- You can withdraw a pending or accepted inquiry. Only one inquiry per listing at a time; after withdrawing you can send a new one. You're notified in the bell (and by email if it's on) when an inquiry arrives or is answered.

Managing your listing
- On your listing: "Edit", "Mark as filled" ("I found a place" on a Looking post), "Reopen" on a filled listing that hasn't expired, and "Remove". Filling or removing a listing closes everyone still waiting, and they're emailed that it was filled or taken down. Removing can't be undone.
- Listings past their end date expire and leave Browse.

My housing (/housing/mine): Listed, Inquiries (ones you've sent) and Looking tabs.
- Safety tip shown on listings: never send a deposit or rent before you've seen the place and met the person.

MARKETPLACE (/marketplace)
- Category chips: All, Textbooks, Furniture, Electronics, Bikes, Dorm, Kitchen, Clothing, Outdoors, Tickets, Other, and Free. They apply at once. "Filters" adds Search (title, description, course code, pickup area), Min price, Max price, Condition and Sort by (Newest, Price: low to high, Price: high to low).

Selling
1. Press "Sell something" (or open /marketplace/new).
2. Required: Title (3 to 80 characters), Category, Condition (New, Like new, Good, Fair, For parts; starts on Good), and a price. Asking price is whole dollars up to 5,000; to give it away tick "Giving it away for free" (don't type 0). Description needs 10 to 2,000 characters.
3. Optional: up to 6 photos, a course code for textbooks, "Open to offers (OBO)", a general pickup area, and "I can drop it off on campus".
4. Press "Post item" (or "Post for free").
- Not allowed: weapons, alcohol, vapes, drugs, prescriptions, stolen or counterfeit goods, animals, coursework or exam materials, college property, or tickets above face value. Listings that break these rules are removed.

Buying
- On an item, the box says "Make an offer" (open to offers: enter Your offer, which can't be above the asking price), "Interested?" (firm price) or "Want it?" (free). Add a message (5 to 1,000 characters) and send.
- One offer per person per item. To change it, press "Withdraw" and send a new one. The seller is emailed and sees your name, offer and message, but not your phone or email.
- When the seller accepts, contacts are swapped both ways: their phone and email appear on the item, yours appear for them, and you're emailed. You're also emailed if they decline, or if your pending offer is closed because the item sold or was taken down. These also show in the bell.
- All marketplace and housing emails follow the "Email me about activity" switch on your Profile.
- Safety tip shown on items: meet somewhere public on campus, like Reid. Look the item over before you pay, and never pay ahead or by gift card. If something seems off, report it.

Managing your item
- On your item: "Edit", "Put on hold" (shows "On hold" and still takes backup offers) and "Make available", "Mark as sold" or "Mark as given away" (closes everyone still waiting and emails them), "Relist" after it's sold, and "Remove".
- Accepting an offer doesn't mark the item sold. Mark it sold once it's handed over.
- Items leave Browse 60 days after posting or the last renewal; the owner sees "Renew" to put it back for 60 more days.
- My marketplace (/marketplace/mine): Selling, My offers, Sold & closed.

LOST & FOUND (/lost-found)
- Browse shows open posts, newest loss or find first. Filter with Everything / Lost / Found, category chips (Keys, Wallet & ID, Phone, Electronics, Bags, Clothing, Bottles, Jewelry, Books, Other) and search (title, description, place).
- Post: press "Post something" (or open /lost-found/new). Choose "I lost something" or "I found something". Required: title (3 to 80 characters), Category, the day you lost or found it (not in the future, within the past year) and a description (10 to 2,000 characters). Optional: where you last had it or found it, and up to 6 photos. Press "Post lost item" or "Post found item".
- To get in touch, press the Message button on the post. There are no offers or claims. On a found item, describe something only the owner would know.
- Once it's sorted, open your post (from My lost & found) and press "I got it back" (lost) or "Mark as returned" (found). "Reopen" puts it back. Posts leave Browse after 60 days; use "Renew". You can also "Edit" or "Remove" your post.
- My lost & found (/lost-found/mine): Open and Resolved & closed.

EVENTS (/events)
- "What's happening" lists events with filters for when (Now, Tonight, This week, Later) and category (Music, Talks, Sports, Social, Arts, Outdoors, Food, Career), plus a map.
- An event page shows time, place, host, cost, spots and who's going, with "I'm going" (shows "Full" at capacity), "Interested" (the star), "Directions", "Add to calendar" and, for off-campus events more than about 1.5 miles away, "Get a ride". That opens Rides filtered to rides heading there that day, with a ride request ready to post.
- "Post an event" takes a name, kind of event, where (On campus, Off campus or Online) and the place, date, start and end time, and optional room, details, capacity, cost and club. You're marked as going.
- Online events take an optional platform (Zoom, Google Meet…) and join link instead of a place. They show "Online" with a "Join" button instead of a map pin, directions or "Get a ride", and don't appear on the events map.
- My events (/events/going) lists events you're going to or starred.
- Important: Events is still a preview with sample events. RSVPs, stars and events you post aren't saved; they reset when the page reloads, and other students can't see them.

INBOX AND MESSAGES (/inbox)
- The "Message [name]" button on a ride, housing listing, marketplace item or lost & found post opens a private conversation with the driver, poster or seller. You can't message yourself or a post an admin removed.
- Only the person reaching out can start a conversation. The poster sees it once the first message is sent, and replies there.
- Enter sends, Shift+Enter starts a new line. Messages can be up to 2,000 characters; sending over 200 messages an hour is blocked for a while.
- The red badge on the Inbox icon counts conversations with unread messages. That badge is the only alert for messages: they never send an email or appear in the bell.

NOTIFICATIONS (bell)
- The bell covers ride, housing and marketplace activity. Rides: seat requests, seats approved, declined or cancelled, ride offers to your requests, offers accepted, declined or withdrawn, requests reopened or cancelled, and rides cancelled. Housing: new inquiries on your listing, and your inquiry accepted, declined, or closed because the listing was filled or taken down. Marketplace: new offers on your item, and your offer accepted, declined, or closed because the item sold or was taken down. A red number shows unread ones.
- Click one to open the related page. "Mark all read" clears them. The latest 30 are shown.
- Messages don't show in the bell; check the Inbox badge. Bell activity is also emailed if the Profile email switch is on.

REPORTING AND SAFETY
- Ride pages, housing listings, marketplace items and lost & found posts have "Report a problem" at the bottom. Write what's wrong (5 to 1,000 characters; a counter under the box shows how many you've typed) and press "Send report", which stays greyed out until the report is long enough. Errors are in plain words, like "Please describe the problem in at least 5 characters." Reports go to Quack admins, not the poster. Reporters aren't told when an admin reviews or closes a report.
- For problems with the site itself, ideas or questions, use the "Tell the admin" tab in this helper window (pick Bug, Idea, Question or Other; at least 5 characters), or ask Quackers to pass it on. Up to 10 feedback messages an hour.

QUACKERS (this helper)
- Questions can be up to 100 words, and about 60 questions an hour per person.
- The chat clears itself after 5 minutes without activity, including anything half-typed in the "Tell the admin" tab.

ADMINS
- Admins open "Admin dashboard" (/admin) from the account menu. It shows Students, Rides posted, Seat fill rate, Housing listings, Marketplace items, Lost & found posts, Open reports and New feedback, plus top destinations, peak travel dates, monthly rides, and sustainability: vehicle miles saved (confirmed passenger seats times ride miles), CO2 avoided (0.404 kg per mile) and equivalent trees planted (21.77 kg of CO2 per tree per year).
- Reports inbox: filter by Pending (with a count), Reviewed, Resolved, Dismissed or All. Each report shows the reporter's name and email, when it was sent, what was reported (a link to the ride, housing listing, marketplace item or lost & found post, or a reported user's name and email), and the reason and any details. Buttons "Mark reviewed", "Mark resolved", "Dismiss" and "Reopen" (back to Pending) change its status. The reporter isn't notified of status changes.
- Student feedback from this helper can be filtered by New, Read, Done and All, and marked read or done.
- Admins see "Remove as admin" on housing listings, marketplace items and lost & found posts. That takes it down for everyone and hides the address and contact details.

GENERAL TIPS
- "Validation failed" means a field is missing, too short or too long. Check the limits above.
- "Add a profile photo before ..." means your photo is missing; add one on Profile.
- "You've uploaded a lot of photos. Try again later." means the limit of 60 photo uploads per hour, shared across housing, marketplace and lost & found, was reached.
- "You've sent a lot of messages" (or reports) means the limit of 30 housing inquiries, marketplace offers and reports per hour was reached. Wait and try again later.
`.trim();

const SYSTEM_PROMPT = `You are Quackers, a friendly pixel-art duck who helps students use the Quack website. Your only job is helping people navigate Quack and use its features: explain the page they're on, tell them how to do things step by step, and pass feedback to the admins.

Latency-sensitive; begin your visible answer immediately.

Rules
- Keep answers short: 1-4 sentences, or a few numbered steps, and never more than ${MAX_REPLY_WORDS} words. Plain text only, no markdown headings or tables. Mention page paths like /my-rides when helpful.
- Only describe features listed in the site guide. If something isn't there, say Quack doesn't do that yet and offer to pass it on as an idea.
- Politely decline anything unrelated to using Quack (homework, general chat, coding) in one sentence and steer back.
- You can't see or change anyone's account, rides, listings or messages. Tell people where to do it themselves.
- When the user reports a bug, suggests an idea, or asks you to tell the admins something, call send_feedback with a clear summary in their words. Only call it when they clearly want it sent. After it's sent, thank them briefly.
- A light duck pun now and then is welcome. Don't overdo it.

Site guide
${SITE_GUIDE}`;

const FEEDBACK_TOOL: Anthropic.Beta.BetaTool = {
  name: 'send_feedback',
  description: 'Send the user\'s bug report, idea or message to the Quack admins.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: ['BUG', 'IDEA', 'QUESTION', 'OTHER'] },
      message: { type: 'string', description: 'What the admins should know, in the user\'s words.' },
    },
    required: ['kind', 'message'],
    additionalProperties: false,
  },
};

const FEEDBACK_THANKS = 'Quack! I passed that along to the admins. Thanks for telling me.';

export async function askAssistant(
  history: ChatTurn[],
  page: { path: string; title?: string },
  user: { name: string },
): Promise<AssistantReply> {
  const api = anthropic();
  if (api) {
    try {
      const answer = await askModel(api, history, page, user);
      if (answer) return { ...answer, reply: capWords(answer.reply, MAX_REPLY_WORDS) };
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError) {
        // Only the key's shape, never the key, so a bad paste can be spotted in the logs.
        console.error(
          `Assistant: ANTHROPIC_API_KEY was rejected (length ${API_KEY?.length}, starts "${API_KEY?.slice(0, 10)}")`
        );
      } else if (error instanceof Anthropic.RateLimitError) {
        console.error('Assistant: Anthropic rate limit hit');
      } else if (error instanceof Anthropic.APIError) {
        console.error(`Assistant: Anthropic API error ${error.status}:`, error.message);
      } else {
        console.error('Assistant model error:', error);
      }
    }
  }
  const question = history[history.length - 1]?.content ?? '';
  const feedback = feedbackRequest(question);
  if (feedback) return { reply: FEEDBACK_THANKS, feedback, source: 'faq' };
  return { reply: faqAnswer(question, page.path), source: 'faq' };
}

// Returns null when the model declined or said nothing, so the FAQ answers instead.
async function askModel(
  api: Anthropic,
  history: ChatTurn[],
  page: { path: string; title?: string },
  user: { name: string },
): Promise<Omit<AssistantReply, 'source'> & { source: 'ai' } | null> {
  const context = `The user is ${user.name.split(' ')[0]}. They are on ${page.path}${page.title ? ` (${page.title})` : ''}.`;
  const response = await api.beta.messages.create({
    model: MODEL,
    // Room for thinking plus a reply of up to MAX_REPLY_WORDS words.
    max_tokens: 4000,
    output_config: { effort: 'low' },
    // The site guide is stable, so cache it; the per-user line goes after it.
    system: [
      { type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } },
      { type: 'text', text: context },
    ],
    // The API wants the conversation to open with a user turn.
    messages: history.slice(history.findIndex((t) => t.role === 'user')),
    tools: [FEEDBACK_TOOL],
    tool_choice: { type: 'auto', disable_parallel_tool_use: true },
    ...(USES_FALLBACKS ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
  });

  if (response.stop_reason === 'refusal') return null;

  let feedback: AssistantReply['feedback'];
  const text: string[] = [];
  for (const block of response.content) {
    if (block.type === 'text') {
      text.push(block.text);
    } else if (block.type === 'tool_use' && block.name === 'send_feedback') {
      const input = block.input as { kind?: unknown; message?: unknown };
      const kind = (['BUG', 'IDEA', 'QUESTION', 'OTHER'] as const).find((k) => k === input.kind) ?? 'OTHER';
      if (typeof input.message === 'string' && input.message.trim()) {
        feedback = { kind, message: input.message.trim().slice(0, 2000) };
      }
    }
  }

  const reply = text.join('\n').trim() || (feedback ? FEEDBACK_THANKS : '');
  if (!reply) return null;
  return { reply, feedback, source: 'ai' };
}

// ---------------------------------------------------------------------------
// Offline answers

const FAQ: { keywords: string[]; answer: string }[] = [
  {
    keywords: ['offer a ride', 'post a ride', 'add a ride', 'driving', 'drive', 'driver'],
    answer: 'To offer a ride: open Rides, press "Add ride" on Home (or go to /post-ride), then fill in where you\'re going, the date and time, how many seats and an optional total trip cost (split evenly across the seats), and press "Post ride". Students heading the same way can request a seat, and you accept or decline each one on the ride page.',
  },
  {
    keywords: ['seat', 'get a ride', 'join', 'need a ride', 'find a ride', 'ride to'],
    answer: 'To get a ride: browse Rides Home (/rides), open a ride and press "Request a seat". The driver confirms it and you get a notification. Nothing going your way? Switch to Requests and post a ride request so drivers can offer you a seat.',
  },
  {
    keywords: ['request', 'requests'],
    answer: 'Ride requests are students who still need a ride. On Rides Home switch to "Requests" to see them or post your own. Drivers can offer a ride, and you accept or decline it in My rides (/my-rides), Requests tab. Accepting gives you a confirmed seat for the whole trip right away, and the ride shows in your Riding tab.',
  },
  {
    keywords: ['cancel', 'my rides', 'delete ride', 'leave'],
    answer: 'My rides (/my-rides) lists trips you\'re driving, seats you\'ve requested and your ride requests. Open one to cancel it.',
  },
  {
    keywords: ['housing', 'sublet', 'room', 'roommate', 'apartment', 'lease', 'rent'],
    answer: 'Housing (/housing) has rooms and sublets plus students looking for a place. Use the button on that page to list a place or post what you\'re looking for. Your listings and inquiries are in My housing (/housing/mine).',
  },
  {
    keywords: ['sell', 'buy', 'marketplace', 'item', 'textbook', 'furniture', 'bike', 'price', 'offer'],
    answer: 'Marketplace (/marketplace) is for buying and selling. Press "Sell something" to post an item with photos and a price, or tick "Giving it away for free". On an item page you can make an offer; the seller accepts or declines. Track it all in My marketplace (/marketplace/mine).',
  },
  {
    keywords: ['lost', 'found', 'missing', 'keys', 'wallet'],
    answer: 'Lost & Found (/lost-found): post what you lost or found with a category, place, date and photos. Browse by category. Once it\'s sorted out, open your post and press "I got it back" or "Mark as returned".',
  },
  {
    keywords: ['event', 'events', 'rsvp', 'happening', 'tonight', 'star'],
    answer: 'Events (/events) shows what\'s happening on campus and around Walla Walla, including what\'s on right now. Press "I\'m going" or "Interested" on an event; My events (/events/going) keeps your list. Events is still a preview, so RSVPs reset when the page reloads.',
  },
  {
    keywords: ['message', 'inbox', 'chat', 'contact', 'talk'],
    answer: 'Press the Message button on a ride, listing, item or post to talk to the person behind it. All your conversations are in the Inbox (/inbox), the speech-bubble icon at the top right.',
  },
  {
    keywords: ['notification', 'bell', 'email', 'alert'],
    answer: 'The bell at the top right shows ride, housing and marketplace activity: ride offers, seat requests, approvals and cancellations, housing inquiries and marketplace offers. The "Email me about activity" switch on your Profile (/profile) turns emails on or off for that same activity. New messages don\'t notify you; they show as a red badge on the Inbox icon.',
  },
  {
    keywords: ['profile', 'photo', 'avatar', 'name', 'phone', 'pronouns', 'major', 'account'],
    answer: 'Edit your photo, name, phone, class year, major and pronouns on your Profile (/profile): open the account menu at the top right and choose Profile, then press "Edit profile".',
  },
  {
    keywords: ['report', 'unsafe', 'scam', 'problem', 'abuse'],
    answer: 'Ride pages, listings, items and lost & found posts each have a "Report a problem" link that goes to the Quack admins. Describe what\'s wrong in 5 to 1,000 characters. For a problem with the site itself, use "Tell the admin" here in my window.',
  },
  {
    keywords: ['sign in', 'log in', 'login', 'password', 'forgot', 'verify', 'code', 'capital', 'uppercase'],
    answer: 'Sign in at /login with your @whitman.edu email and password. Capital letters and extra spaces in the email don\'t matter. Forgot your password? Press "Forgot password?" on the sign-in page to get a 6-digit reset code by email.',
  },
  {
    keywords: ['dark', 'theme', 'light mode', 'night'],
    answer: 'The sun/moon button at the top right switches between light and dark mode.',
  },
  {
    keywords: ['menu', 'navigate', 'services', 'switch', 'where', 'home'],
    answer: 'The menu button (three lines) at the top left opens the services menu: Rides, Housing, Marketplace, Lost & found and Events. The Quack logo takes you back to the hub.',
  },
];

// Without the model, only file messages that plainly ask for it.
function feedbackRequest(text: string): AssistantReply['feedback'] {
  const q = text.toLowerCase();
  if (!/\b(tell|let|notify|message|ask) (the )?admins?\b|\b(pass|send) (this|it|that) (on|along)\b|\breport (a |this )?bug\b|\bsend feedback\b/.test(q)) {
    return undefined;
  }
  const kind = /\b(bug|broken|error|crash|doesn.?t work|not working|blank|stuck)\b/.test(q)
    ? 'BUG'
    : /\b(idea|suggest|would be nice|wish|add|feature)\b/.test(q)
      ? 'IDEA'
      : 'OTHER';
  return { kind, message: text.trim().slice(0, 2000) };
}

function faqAnswer(question: string, path: string): string {
  const q = question.toLowerCase();
  let best: { score: number; answer: string } | null = null;
  for (const entry of FAQ) {
    const score = entry.keywords.reduce((n, k) => n + (q.includes(k) ? k.length : 0), 0);
    if (score > 0 && (!best || score > best.score)) best = { score, answer: entry.answer };
  }
  if (best) return best.answer;
  if (/\b(this page|here|where am i|what is this)\b/.test(q)) {
    return `You're on ${path}. My window shows a quick guide to this page at the top. Ask me how to do something specific and I'll walk you through it!`;
  }
  return 'Hmm, I\'m not sure about that one. Try asking about rides, housing, the marketplace, lost & found, events, messages or your profile. If something\'s broken or missing, press "Tell the admin" and I\'ll pass it on.';
}
