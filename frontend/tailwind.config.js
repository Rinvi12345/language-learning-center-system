/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // Обычные системные шрифты вместо декоративных Manrope/Unbounded.
      // font-display намеренно совпадает с font-sans, чтобы заголовки
      // не выделялись отдельной гарнитурой.
      fontFamily: {
        sans: ['Segoe UI', 'Tahoma', 'system-ui', 'Arial', 'sans-serif'],
        display: ['Segoe UI', 'Tahoma', 'system-ui', 'Arial', 'sans-serif'],
      },
      colors: {
        ink: {
          50: '#f6f7f9',
          100: '#eceef2',
          200: '#d5dae2',
          300: '#b0b9c8',
          400: '#8593a8',
          500: '#66758d',
          600: '#515e74',
          700: '#424c5e',
          800: '#394150',
          900: '#333945',
          950: '#22262f',
        },
        brand: {
          50: '#eef6ff',
          100: '#d9ebff',
          200: '#bcdcff',
          300: '#8ec6ff',
          400: '#59a6ff',
          500: '#3383fb',
          600: '#1d63f0',
          700: '#164edc',
          800: '#1841b2',
          900: '#1a3a8c',
          950: '#152555',
        },
        mint: {
          50: '#eefdf6',
          100: '#d6fbe8',
          200: '#aff5d3',
          300: '#76ecb5',
          400: '#37d990',
          500: '#13bf74',
          600: '#079c5d',
          700: '#067c4c',
          800: '#09623e',
          900: '#095035',
        },
        amber: {
          400: '#fbbf24',
          500: '#f59e0b',
          600: '#d97706',
        },
      },
      // Тени убраны: плоские рамки читаются проще и не отвлекают.
      boxShadow: {
        soft: 'none',
        lift: 'none',
        glow: 'none',
      },
      borderRadius: {
        xl2: '0.5rem',
      },
      // Декоративные анимации отключены; animate-spin остаётся для индикаторов.
      keyframes: {
        'fade-up': {
          from: { opacity: '1', transform: 'none' },
          to: { opacity: '1', transform: 'none' },
        },
        'fade-in': {
          from: { opacity: '1' },
          to: { opacity: '1' },
        },
        'scale-in': {
          from: { opacity: '1', transform: 'none' },
          to: { opacity: '1', transform: 'none' },
        },
        shimmer: {
          '100%': { transform: 'none' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0s both',
        'fade-in': 'fade-in 0s both',
        'scale-in': 'scale-in 0s both',
      },
    },
  },
  plugins: [],
};
