/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        board: {
          dark: "#769656",
          light: "#eeeed2",
        },
        chess: {
          // Studio palette
          canvas: "#0c1015",
          bg: "#10151b",
          panel: "#171e26",
          sidebar: "#121920",
          surface: "#202a34",
          card: "#1c252e",
          "card-hover": "#25343e",
          border: "#32404b",
          "border-strong": "#475969",
          hover: "#293742",
          muted: "#a1b0bb",
          text: "#f1f6f7",
          subtext: "#c1ced5",
          accent: "#81dca2",
          "accent-hover": "#a9efaf",
          "accent-gradient-start": "#abefaf",
          "accent-gradient-end": "#60c99c",
          // Translucent hairlines for matte/glass surfaces
          hairline: "rgba(255,255,255,0.07)",
          "hairline-strong": "rgba(255,255,255,0.12)",
        },
        move: {
          brilliant: "#1baca6",
          great: "#5b8fbf",
          best: "#81b64c",
          excellent: "#76a948",
          good: "#a8c468",
          book: "#b58863",
          inaccuracy: "#f0c050",
          mistake: "#e69045",
          blunder: "#e84855",
          miss: "#9b59b6",
        },
        eval: {
          white: "#f0f0f0",
          black: "#1a1a1a",
        },
      },
      fontFamily: {
        sans: ['"Manrope"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "monospace"],
      },
      /**
       * Elevation scale — multi-layered, low-opacity shadows.
       * Each level pairs a tight contact shadow with a wide diffused one so
       * surfaces read as lifted rather than outlined.
       */
      boxShadow: {
        "elev-1": "0 1px 2px rgba(0,0,0,0.22), 0 1px 3px rgba(0,0,0,0.12)",
        "elev-2":
          "0 1px 2px rgba(0,0,0,0.24), 0 3px 8px -2px rgba(0,0,0,0.22), 0 8px 20px -6px rgba(0,0,0,0.20)",
        "elev-3":
          "0 1px 2px rgba(0,0,0,0.26), 0 6px 14px -4px rgba(0,0,0,0.26), 0 16px 36px -10px rgba(0,0,0,0.30)",
        "elev-4":
          "0 2px 4px rgba(0,0,0,0.28), 0 10px 24px -6px rgba(0,0,0,0.32), 0 28px 60px -16px rgba(0,0,0,0.40)",
        "accent-glow": "0 0 20px -4px rgba(129, 182, 76, 0.45)",
        "accent-glow-lg": "0 8px 30px -4px rgba(129, 182, 76, 0.55)",
        // Upward variant for bottom-anchored bars
        "elev-up":
          "0 -1px 2px rgba(0,0,0,0.20), 0 -6px 16px -6px rgba(0,0,0,0.24), 0 -16px 34px -12px rgba(0,0,0,0.26)",
        // Inner top highlight that gives matte panels a lit edge
        rim: "inset 0 1px 0 rgba(255,255,255,0.06)",
        "rim-strong": "inset 0 1px 0 rgba(255,255,255,0.12)",
        "rim-accent": "inset 0 1px 0 rgba(255,255,255,0.35)",
      },
      transitionTimingFunction: {
        // Gentle deceleration for surface + color changes
        soft: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      animation: {
        "eval-slide": "evalSlide 0.4s ease-in-out",
        "fade-in": "fadeIn 0.2s ease-in-out",
      },
      keyframes: {
        evalSlide: {
          "0%": { transform: "scaleY(0)" },
          "100%": { transform: "scaleY(1)" },
        },
        fadeIn: {
          "0%": { opacity: "0", transform: "translateY(4px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
    },
  },
  plugins: [],
};
