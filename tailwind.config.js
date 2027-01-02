/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Archivo Variable"', "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        sans: ['"Archivo Variable"', "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      // what is pressed is round like a bead (rounded-full); what holds something has a small corner
      borderRadius: { DEFAULT: "4px", md: "6px", lg: "8px", xl: "10px", "2xl": "10px" },
      colors: {
        // painted water and what is written on it: the same by day and by night (PAINT in lib/plate.ts)
        ground: "#17535c",
        deep: "#0f3f47",
        cream: "#f4f1e6",
        paper: "rgb(var(--paper) / <alpha-value>)",
        canvas: "rgb(var(--canvas) / <alpha-value>)",
        side: "rgb(var(--side) / <alpha-value>)",
        raised: "rgb(var(--raised) / <alpha-value>)",
        line: "rgb(var(--line) / <alpha-value>)",
        ink: "rgb(var(--ink) / <alpha-value>)",
        muted: "rgb(var(--muted) / <alpha-value>)",
        accent: "rgb(var(--accent) / <alpha-value>)",
        "on-accent": "rgb(var(--on-accent) / <alpha-value>)",
        warn: "rgb(var(--warn) / <alpha-value>)",
        mark: "rgb(var(--mark) / <alpha-value>)",
        other: "rgb(var(--other) / <alpha-value>)",
      },
    },
  },
  plugins: [],
};
