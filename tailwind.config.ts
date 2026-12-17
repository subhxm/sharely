import type { Config } from "tailwindcss";

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "var(--text)",
        paper: "var(--page-bg)",
        acid: "var(--accent-soft)",
        coral: "var(--danger-soft)",
        sky: "var(--surface-muted)",
        violet: "var(--accent)"
      },
      fontFamily: {
        sans: ["var(--font-body)"]
      }
    }
  },
  plugins: []
} satisfies Config;
