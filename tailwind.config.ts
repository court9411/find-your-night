import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      // Every color here maps onto a token in app/globals.css :root.
      colors: {
        background: "rgb(var(--bg) / <alpha-value>)",
        foreground: "rgb(var(--text) / <alpha-value>)",
        surface: {
          DEFAULT: "rgb(var(--surface) / <alpha-value>)",
          2: "rgb(var(--surface-2) / <alpha-value>)",
        },
        line: "rgb(var(--border) / <alpha-value>)",
        // Secondary text. Was white/40 (~#6B6B70 on bg) — too dim outdoors.
        muted: "rgb(var(--text-secondary) / <alpha-value>)",
        accent: {
          DEFAULT: "rgb(var(--green) / <alpha-value>)",
          hover: "rgb(var(--green-hover) / <alpha-value>)",
          dim: "#052e16",
          pink: "rgb(var(--pink) / <alpha-value>)",
          // Legacy rail-section colors; revisit when home sections are rebuilt.
          amber: "#FFC857",
          purple: "#B43DFF",
        },
        crowd: {
          packed: "rgb(var(--crowd-packed) / <alpha-value>)",
          busy: "rgb(var(--crowd-busy) / <alpha-value>)",
          filling: "rgb(var(--crowd-filling) / <alpha-value>)",
          empty: "rgb(var(--crowd-empty) / <alpha-value>)",
        },
        card: "rgb(var(--surface) / <alpha-value>)",
        "card-border": "rgb(var(--border) / <alpha-value>)",
      },
      borderRadius: {
        tag: "var(--radius-sm)",
        thumb: "var(--radius-md)",
        card: "var(--radius-lg)",
        sheet: "var(--radius-xl)",
      },
      spacing: {
        gutter: "var(--space-5)",
      },
      // Type scale. Inter (variable) carries both headings and UI; the neon
      // script (font-script) is only for the logo/hero word.
      fontSize: {
        title: ["31px", { lineHeight: "1.1", letterSpacing: "-0.02em", fontWeight: "850" }],
        section: ["19px", { lineHeight: "1.25", letterSpacing: "-0.01em", fontWeight: "750" }],
        "card-title": ["15px", { lineHeight: "1.3", fontWeight: "700" }],
        meta: ["12.5px", { lineHeight: "1.4" }],
      },
      fontFamily: {
        display: ["var(--font-inter)", "system-ui", "sans-serif"],
        body: ["var(--font-inter)", "system-ui", "sans-serif"],
        script: ["var(--font-script)", "cursive"],
      },
      keyframes: {
        fadeUp: {
          "0%": { opacity: "0", transform: "translateY(16px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        scan: {
          "0%, 100%": { opacity: "0.4" },
          "50%": { opacity: "1" },
        },
        saveBounce: {
          "0%": { transform: "scale(1)" },
          "40%": { transform: "scale(1.3)" },
          "70%": { transform: "scale(0.92)" },
          "100%": { transform: "scale(1)" },
        },
        toastPop: {
          "0%": { opacity: "0", transform: "translate(-50%, 4px) scale(0.9)" },
          "15%": { opacity: "1", transform: "translate(-50%, 0) scale(1)" },
          "100%": { opacity: "1", transform: "translate(-50%, 0) scale(1)" },
        },
        driftFloat: {
          "0%, 100%": { transform: "translateY(0) scale(1)" },
          "50%": { transform: "translateY(-18px) scale(1.05)" },
        },
        pulseRing: {
          "0%": { boxShadow: "0 0 0 0 rgb(var(--green) / 0.5)" },
          "70%": { boxShadow: "0 0 0 22px rgb(var(--green) / 0)" },
          "100%": { boxShadow: "0 0 0 0 rgb(var(--green) / 0)" },
        },
        sheetUp: {
          "0%": { transform: "translateY(100%)" },
          "100%": { transform: "translateY(0)" },
        },
        cardPop: {
          "0%": { transform: "scale(1)" },
          "45%": { transform: "scale(1.1)" },
          "100%": { transform: "scale(1)" },
        },
      },
      animation: {
        fadeUp: "fadeUp 0.6s ease-out forwards",
        scan: "scan 1.6s ease-in-out infinite",
        saveBounce: "saveBounce 0.42s ease-out",
        toastPop: "toastPop 0.25s ease-out forwards",
        driftFloat: "driftFloat 6s ease-in-out infinite",
        pulseRing: "pulseRing 1.6s ease-out infinite",
        cardPop: "cardPop 0.25s ease-out",
        sheetUp: "sheetUp 0.22s ease-out",
      },
    },
  },
  plugins: [],
};
export default config;
