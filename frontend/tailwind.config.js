/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ulfg: {
          blue: "#2e63a6",
          blueDark: "#234b7e",
          blueDeep: "#1c3d66",
          blueHover: "#285792",
          blueLight: "#6697d4",
          gold: "#ebb11d",
          goldDark: "#d49b10",
          indigo: "#3f51b5",
          success: "#2ab27b",
          danger: "#d9534f",
          warning: "#e69f00",
          bg: "#f5f5f5",
          surface: "#ffffff",
          border: "rgba(0, 0, 0, 0.15)",
          text: "#555555",
          heading: "#333333",
          muted: "#777777",
        },
      },
      fontFamily: {
        sans: ['"Open Sans"', "Helvetica", "Arial", "sans-serif"],
        display: ["Lato", '"Open Sans"', "Helvetica", "sans-serif"],
        mono: ["Menlo", "Monaco", "Consolas", '"Courier New"', "monospace"],
      },
    },
  },
  plugins: [],
};
