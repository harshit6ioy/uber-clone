/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // A night street: deep indigo ink, with the yellow of a taxi roof light and the cyan of a live route.
        ink: { DEFAULT: "#0b1020", 2: "#0f1530" },
        surface: { DEFAULT: "#131a30", raised: "#1a2240" },
        line: { DEFAULT: "#26304f", strong: "#3a4670" },
        snow: "#eef1fb",
        mute: "#9aa4c6",
        taxi: { DEFAULT: "#ffc72c", dim: "#e6b01f" },
        route: "#22d3ee",
        go: "#3ddc97",
        alert: "#ff6b78",
        surge: "#ff9f43",
      },
      fontFamily: {
        display: ['"Bricolage Grotesque Variable"', "ui-sans-serif", "system-ui", "sans-serif"],
        sans: ['"Figtree Variable"', "ui-sans-serif", "system-ui", "sans-serif"],
      },
      borderRadius: { xl2: "1.25rem" },
    },
  },
  plugins: [],
};
