import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'media',
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './hooks/**/*.{ts,tsx}'],
  theme: {
    extend: {
      keyframes: {
        deal: {
          from: { opacity: '0', transform: 'translateY(14px) scale(0.95)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
      },
      animation: {
        deal: 'deal 0.35s ease-out both',
      },
    },
  },
  plugins: [],
};

export default config;
