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
          blue: '#002855',      // Primary blue
          gold: '#B5A36A',      // Accent gold
          cream: '#F5F3EF',     // Background cream
          navy: '#001a3a',      // Dark navy
        },
        // Semantic colors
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
        sans: ['Inter var', 'system-ui', 'sans-serif'],
        display: ['Playfair Display', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
}
