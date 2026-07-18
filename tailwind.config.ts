import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          50: "#f4f5f6",
          100: "#d9dde1",
          200: "#bec4cb",
          300: "#9aa7b4",
          400: "#617487",
          500: "#33485e",
          600: "#203245",
          700: "#132131",
          800: "#0d1825",
          900: "#08111b"
        },
        coral: "#ff8c69",
        moss: "#8fb996",
        gold: "#f4c95d"
      },
      fontFamily: {
        display: ["Georgia", "ui-serif", "serif"],
        body: ["'IBM Plex Sans'", "ui-sans-serif", "system-ui", "sans-serif"]
      },
      backgroundImage: {
        grid: "radial-gradient(circle at 1px 1px, rgba(255,255,255,0.08) 1px, transparent 0)"
      }
    }
  },
  plugins: [require("@tailwindcss/typography")]
};

export default config;
