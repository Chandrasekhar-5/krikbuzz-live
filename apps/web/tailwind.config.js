/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "#0B0F14",
        surface: "#121922",
        "surface-raised": "#1A2430",
        border: "#263241",
        "text-primary": "#F4F7FA",
        "text-secondary": "#A7B3C2",
        accent: "#35D07F",
        success: "#35D07F",
        warning: "#F4B740",
        danger: "#F06464",
        info: "#65A9FF",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "monospace"],
      },
    },
  },
  plugins: [],
}
