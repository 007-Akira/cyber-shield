import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    fs: {
      deny: [
        ".env",
        ".env.*",
        "**/*.{crt,pem}",
        "**/.git/**",
        "**/.local/**",
        "**/.venv/**",
        "**/*.zip",
        "**/*.safetensors",
        "**/readable_dataset.csv",
        "**/split_manifest.csv",
      ],
    },
    host: "0.0.0.0",
    watch: { ignored: ["**/.local/**", "**/.venv/**", "**/*.zip"] },
  },
});
