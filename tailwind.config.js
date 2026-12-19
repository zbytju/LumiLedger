/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          '"Noto Sans CJK SC"',
          'Inter',
          'system-ui',
          'sans-serif',
        ],
      },
      borderRadius: {
        '2xl': '1rem',
        '3xl': '1.5rem',
        '4xl': '2rem',
      },
      keyframes: {
        floatOrb: {
          '0%, 100%': { transform: 'translate3d(0, 0, 0) scale(1)' },
          '33%': { transform: 'translate3d(20px, -24px, 0) scale(1.06)' },
          '66%': { transform: 'translate3d(-16px, 18px, 0) scale(0.95)' },
        },
        tabSwitch: {
          '0%': { transform: 'translate3d(0, 14px, 0)', opacity: '0' },
          '100%': { transform: 'translate3d(0, 0, 0)', opacity: '1' },
        },
        panelReveal: {
          '0%': { transform: 'translate3d(0, 16px, 0) scale(0.975)', opacity: '0' },
          '100%': { transform: 'translate3d(0, 0, 0) scale(1)', opacity: '1' },
        },
        sheetUp: {
          '0%': { transform: 'translate3d(0, 100%, 0)', opacity: '0.4' },
          '100%': { transform: 'translate3d(0, 0, 0)', opacity: '1' },
        },
      },
      animation: {
        'float-slow': 'floatOrb 18s ease-in-out infinite',
        'float-slower': 'floatOrb 24s ease-in-out infinite reverse',
        'tab-switch': 'tabSwitch 0.48s cubic-bezier(0.16, 1, 0.3, 1) both',
        'panel-reveal': 'panelReveal 0.46s cubic-bezier(0.16, 1, 0.3, 1) both',
        'sheet-up': 'sheetUp 0.54s cubic-bezier(0.16, 1, 0.3, 1) both',
        'fade-in': 'panelReveal 0.46s cubic-bezier(0.16, 1, 0.3, 1) both',
      },
    },
  },
  plugins: [],
};
