import plugin from 'tailwindcss/plugin';
import colors from 'tailwindcss/colors';

// Colors are CSS variables (RGB channels) so one class works in both themes;
// the values live in src/index.css under :root and .dark.
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;

// Tailwind's status palettes (badges, alerts, category tints) flip in dark
// mode: pale tints become deep ones and deep text becomes pale.
const FLIPPED = ['red', 'emerald', 'amber', 'slate', 'violet', 'rose', 'lime', 'orange'];
const FLIP = { 50: 950, 100: 900, 200: 800, 300: 700, 600: 400, 700: 300, 800: 200, 900: 100 };
const channels = (hex) =>
  hex.replace('#', '').match(/../g).map((h) => parseInt(h, 16)).join(' ');
const flippedColors = Object.fromEntries(
  FLIPPED.map((name) => [name, Object.fromEntries(Object.keys(FLIP).map((shade) => [shade, v(`${name}-${shade}`)]))]),
);
const flippedVars = (dark) =>
  Object.fromEntries(
    FLIPPED.flatMap((name) =>
      Object.entries(FLIP).map(([shade, opposite]) => [
        `--c-${name}-${shade}`,
        channels(colors[name][dark ? opposite : shade]),
      ]),
    ),
  );

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Whitman College colors
        whitman: {
          blue: v('brand'),     // Navy brand ink: headings, links, active marks (pale blue in dark)
          fill: v('brand-fill'), // Navy surfaces behind white text: primary buttons, heroes
          gold: '#B5A36A',      // Accent gold: destination markers, small highlights
          cream: v('page'),     // Page background (name kept for compatibility)
          navy: '#001a3a',      // Deep navy: pressed states, login panel
        },
        ink: {
          DEFAULT: v('ink'),    // Body text
          soft: v('ink-soft'),  // Secondary text (≥ 6:1 on the page)
          faint: v('ink-faint'), // Decorative only, never body text
        },
        line: {
          DEFAULT: v('line'),   // Hairlines and input borders
          strong: v('line-strong'), // Hovered inputs, dashed drop zones
        },
        surface: v('surface'),  // Cards, inputs, header, menus
        muted: v('muted'),      // Tracks, segmented-control wells, skeletons
        sky: {
          DEFAULT: v('sky'),    // Links, focus rings, origin markers
          50: v('sky-50'),
        },
        ...flippedColors,
        primary: {
          50: v('primary-50'),
          100: '#ccddef',
          200: '#99bbdf',
          300: '#6699cf',
          400: '#3377bf',
          500: '#002855',
          600: '#00224a',
          700: '#001c3f',
          800: '#001633',
          900: '#001028',
        },
        accent: {
          50: '#faf9f5',
          100: v('accent-100'),
          200: '#e6e1cc',
          300: '#d4c99e',
          400: '#c4b684',
          500: '#B5A36A',
          600: '#9a8a5a',
          700: '#7f724a',
          800: v('accent-800'),
          900: '#4a422b',
        },
      },
      fontFamily: {
        // Overpass is an open-source revival of Highway Gothic, the US road-sign face.
        sans: ['Overpass', 'system-ui', 'sans-serif'],
        display: ['Overpass', 'system-ui', 'sans-serif'],
        // The duck assistant's retro game look.
        // Pixel-art but readable: real lowercase, weights and spacing.
        pixel: ['"Pixelify Sans"', 'system-ui', 'sans-serif'],
        // Body text in the duck assistant. Designed by the Braille Institute so
        // similar letters (I l 1, O 0, b d) are easy to tell apart.
        reading: ['"Atkinson Hyperlegible"', 'Overpass', 'system-ui', 'sans-serif'],
        // Chunky 8-bit face, only for the title bar where it's big and short.
        'pixel-title': ['"Press Start 2P"', 'monospace'],
      },
      fontSize: {
        // 1.25 modular scale from a 16px base
        'title': ['2rem', { lineHeight: '2.375rem', letterSpacing: '-0.015em', fontWeight: '700' }],
        'heading': ['1.5625rem', { lineHeight: '1.875rem', letterSpacing: '-0.01em', fontWeight: '700' }],
        'subhead': ['1.25rem', { lineHeight: '1.625rem', fontWeight: '600' }],
      },
      borderRadius: {
        'control': '10px',
        'panel': '14px',
      },
      boxShadow: {
        'card': 'var(--shadow-card)',
        'raised': 'var(--shadow-raised)',
        'dialog': 'var(--shadow-dialog)',
      },
      transitionTimingFunction: {
        'out-soft': 'cubic-bezier(0.2, 0.7, 0.2, 1)',
      },
      transitionDuration: {
        'fast': '160ms',
        'base': '220ms',
        'slow': '320ms',
      },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({ ':root': flippedVars(false), '.dark': flippedVars(true) });
    }),
  ],
}
