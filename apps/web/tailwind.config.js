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
        background: "#090E14",
        surface: "#141E29",
        "surface-raised": "#1C2938",
        "surface-hover": "#243346",
        border: "#263241",
        "border-hover": "#3E4C5F",
        "text-primary": "#F4F7FA",
        "text-secondary": "#A7B3C2",
        "text-muted": "#7A8798",
        accent: "#B8F34A",
        "accent-dark": "#6FA31E",
        success: "#19C784",
        warning: "#F4B740",
        danger: "#F06464",
        info: "#65A9FF",
        cricket: {
          lime: "#B8F34A",
          green: "#19C784",
          charcoal: "#090E14",
          slate: "#141E29",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        display: ["Manrope", "Inter", "system-ui", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      fontSize: {
        "score-lg": ["3rem", { lineHeight: "1.1", fontWeight: "800", letterSpacing: "-0.02em" }],
        "score-xl": ["2.25rem", { lineHeight: "1.15", fontWeight: "800", letterSpacing: "-0.01em" }],
      },
      boxShadow: {
        "card": "0 1px 3px 0 rgb(0 0 0 / 0.4), 0 1px 2px -1px rgb(0 0 0 / 0.4)",
        "card-hover": "0 10px 25px -5px rgb(0 0 0 / 0.3), 0 8px 10px -6px rgb(0 0 0 / 0.3)",
        "glow": "0 0 24px rgb(184 243 74 / 0.15)",
      },
      borderRadius: {
        xl: "12px",
        "2xl": "16px",
        "3xl": "24px",
      },
      animation: {
        "pulse-live": "pulse-live 2s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "fade-in": "fade-in 0.4s ease-out",
        "slide-up": "slide-up 0.5s ease-out",
      },
      keyframes: {
        "pulse-live": {
          "0%, 100%": { opacity: "1", boxShadow: "0 0 0 0 rgb(184 243 74 / 0.4)" },
          "50%": { opacity: "0.7", boxShadow: "0 0 0 8px rgb(184 243 74 / 0)" },
        },
        "fade-in": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "slide-up": {
          "0%": { opacity: "0", transform: "translateY(20px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
    },
  },
  plugins: [],
}
