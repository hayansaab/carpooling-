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
Quack is a website for Whitman College students (Walla Walla, WA). Only @whitman.edu accounts can sign up, and everyone needs a profile photo before using the site.

Getting around
- The menu button (three lines) at the top left opens the services menu: Carpool, Housing, Marketplace, Lost & Found and Events. The Quack logo goes back to the hub homepage, which has a tile for each service.
- Top right: Inbox (messages), the bell (notifications), the light/dark theme toggle, and the account menu (Profile, Admin dashboard for admins, Sign out).
- On phones each service's tabs sit in a bar along the bottom of the screen.

Carpool (/rides)
- Home lists upcoming rides, soonest first. A toggle switches between "Rides" and "Requests" (students who still need a ride). "Filters" narrows the list.
- Offer a ride: on Home, with "Rides" selected, press "Add ride" (or go to /post-ride). Enter origin, destination, optional stops along the way, date and time, seats and a suggested contribution.
- Get a seat: open a ride and press "Request a seat". The driver confirms or declines, and you get a notification.
- No ride going your way? Switch to Requests and press "Request a ride". Drivers can offer you a seat; you accept or decline the offer.
- Drivers can offer a seat to someone's request straight from the Requests list.
- My rides (/my-rides) shows trips you're driving, seats you've requested and your ride requests. Cancel from there or from the ride page.
- Phone numbers are shared only with confirmed ride partners.

Housing (/housing)
- Browse rooms and sublets ("Places to live") or students "Looking for housing"; there is a map.
- List a place or post what you're looking for with the button on the Housing page. Other students can send an inquiry.
- My housing (/housing/mine) shows your listings, inquiries you've sent and your wanted posts.

Marketplace (/marketplace)
- Textbooks, furniture, bikes and more. Search, filter by price and condition, and sort by newest or price.
- Sell something with "Sell something" (/marketplace/new): photos, title, price (0 means free) and condition.
- On an item page you can make an offer. The seller accepts or declines; mark an item sold when it's gone.
- My marketplace (/marketplace/mine) shows what you're selling, offers you've made and what's sold.

Lost & Found (/lost-found)
- Post something you lost or something you found, with a category, place, date and photos.
- Browse by category. When it's sorted out, mark the post resolved from My lost & found (/lost-found/mine).

Events (/events)
- "What's happening" on campus and around Walla Walla, with what's going on right now, a map, and RSVP / star buttons. My events (/events/going) lists what you're going to and what you've starred.

Messaging and notifications
- The Message button on a ride, listing, item or post opens a conversation with that driver, host, seller or poster. All conversations live in the Inbox (/inbox).
- The bell shows offers, seat requests, approvals and cancellations. Email notifications can be turned on or off on the Profile page.

Profile (/profile)
- Press "Edit profile" to change your photo, name, phone, class year, major and pronouns, and the email notification setting.

Safety
- Ride pages, listings, items and lost & found posts have a "Report a problem" link that sends a report to Quack admins.
- Problems with the site itself, or ideas, can go to the admins through the "Tell the admin" tab in this helper window, or by asking you to pass it on.

Admins
- Admins open the Admin dashboard from the account menu. It shows platform stats, sustainability impact, and the student feedback sent through this helper, which they can mark read or done.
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
    answer: 'To offer a ride: open Carpool, press "Add ride" on Home (or go to /post-ride), then fill in where you\'re going, when, how many seats and a suggested contribution. Students heading the same way can request a seat.',
  },
  {
    keywords: ['seat', 'get a ride', 'join', 'need a ride', 'find a ride', 'ride to'],
    answer: 'To get a ride: browse Carpool Home (/rides), open a ride and press "Request a seat". The driver confirms it and you get a notification. Nothing going your way? Switch to Requests and post a ride request so drivers can offer you a seat.',
  },
  {
    keywords: ['request', 'requests'],
    answer: 'Ride requests are students who still need a ride. On Carpool Home switch to "Requests" to see them or post your own. Drivers can offer a seat, and you accept or decline the offer.',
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
    answer: 'Marketplace (/marketplace) is for buying and selling. Press "Sell something" to post an item with photos and a price (0 means free). On an item page you can make an offer; the seller accepts or declines. Track it all in My marketplace (/marketplace/mine).',
  },
  {
    keywords: ['lost', 'found', 'missing', 'keys', 'wallet'],
    answer: 'Lost & Found (/lost-found): post what you lost or found with a category, place, date and photos. Browse by category, and mark your post resolved in My lost & found once it\'s sorted out.',
  },
  {
    keywords: ['event', 'events', 'rsvp', 'happening', 'tonight', 'star'],
    answer: 'Events (/events) shows what\'s happening on campus and around Walla Walla, including what\'s on right now. RSVP or star an event; My events (/events/going) keeps your list.',
  },
  {
    keywords: ['message', 'inbox', 'chat', 'contact', 'talk'],
    answer: 'Press the Message button on a ride, listing, item or post to talk to the person behind it. All your conversations are in the Inbox (/inbox), the speech-bubble icon at the top right.',
  },
  {
    keywords: ['notification', 'bell', 'email', 'alert'],
    answer: 'The bell at the top right shows offers, seat requests, approvals and cancellations. You can turn email notifications on or off on your Profile (/profile).',
  },
  {
    keywords: ['profile', 'photo', 'avatar', 'name', 'phone', 'pronouns', 'major', 'account'],
    answer: 'Edit your photo, name, phone, class year, major and pronouns on your Profile (/profile): open the account menu at the top right and choose Profile, then press "Edit profile".',
  },
  {
    keywords: ['report', 'unsafe', 'scam', 'problem', 'abuse'],
    answer: 'Ride pages, listings, items and lost & found posts each have a "Report a problem" link that goes to the Quack admins. For a problem with the site itself, use "Tell the admin" here in my window.',
  },
  {
    keywords: ['dark', 'theme', 'light mode', 'night'],
    answer: 'The sun/moon button at the top right switches between light and dark mode.',
  },
  {
    keywords: ['menu', 'navigate', 'services', 'switch', 'where', 'home'],
    answer: 'The menu button (three lines) at the top left opens the services menu: Carpool, Housing, Marketplace, Lost & Found and Events. The Quack logo takes you back to the hub.',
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
