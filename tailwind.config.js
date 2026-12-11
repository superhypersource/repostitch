import forms from '@tailwindcss/forms';
import tokenPreset from './src/design-system/tailwind.preset.mjs';

/** @type {import('tailwindcss').Config} */
export default {
  presets: [tokenPreset],
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  plugins: [forms],
};
