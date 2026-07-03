/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Surface colors map to CSS variables — enables dark/light theme switching
        surface: {
          900: 'var(--s900)',
          800: 'var(--s800)',
          700: 'var(--s700)',
          600: 'var(--s600)',
          500: 'var(--s500)',
          400: 'var(--s400)',
        },
        accent: {
          blue:   '#58a6ff',
          green:  '#3fb950',
          orange: '#d29922',
          red:    '#f85149',
          purple: '#bc8cff',
          teal:   '#39d353',
        },
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Fira Code', 'Consolas', 'monospace'],
      },
    },
  },
  plugins: [],
}
