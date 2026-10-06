/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Whitman College colors
        whitman: {
          blue: '#002855',      // Primary navy: brand, primary actions
          gold: '#B5A36A',      // Accent gold: destination markers, small highlights
          cream: '#F4F6F8',     // Cool off-white page background (name kept for compatibility)
          navy: '#001a3a',      // Deep navy: pressed states, login panel
        },
        ink: {
          DEFAULT: '#1A2333',   // Body text
          soft: '#4F5B6B',      // Secondary text (≥ 6:1 on off-white)
          faint: '#8892A0',     // Decorative only, never body text
        },
        line: '#DCE2E9',        // Hairlines and input borders
        sky: {
          DEFAULT: '#255FC4',   // Links, focus rings, origin markers
          50: '#EEF3FC',
        },
        primary: {
          50: '#e6eef7',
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
          100: '#f5f3eb',
          200: '#e6e1cc',
          300: '#d4c99e',
          400: '#c4b684',
          500: '#B5A36A',
          600: '#9a8a5a',
          700: '#7f724a',
          800: '#645a3a',
          900: '#4a422b',
        },
      },
      fontFamily: {
        // Overpass is an open-source revival of Highway Gothic, the US road-sign face.
        sans: ['Overpass', 'system-ui', 'sans-serif'],
        display: ['Overpass', 'system-ui', 'sans-serif'],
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
        'card': '0 1px 2px rgba(0, 40, 85, 0.06), 0 0 0 1px rgba(0, 40, 85, 0.06)',
        'raised': '0 10px 28px -10px rgba(0, 40, 85, 0.22), 0 0 0 1px rgba(0, 40, 85, 0.06)',
        'dialog': '0 24px 60px -16px rgba(0, 26, 58, 0.35)',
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
  plugins: [],
}
