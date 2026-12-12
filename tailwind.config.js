import forms from '@tailwindcss/forms';
import shsTokensPreset from '@superhypersource/tokens/tailwind.preset.js';

/** @type {import('tailwindcss').Config} */
export default {
  presets: [shsTokensPreset],
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  plugins: [forms],
};
