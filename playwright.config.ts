import { defineConfig } from "@playwright/test";
import { randomBytes, scryptSync } from "node:crypto";
const port = process.env.E2E_PORT || "3000";
const baseUrl = "http://localhost:" + port;
const password =
    process.env.E2E_ADMIN_PASSWORD || randomBytes(24).toString("hex"),
  salt = randomBytes(16);
process.env.E2E_ADMIN_PASSWORD = password;
export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: baseUrl,
    launchOptions: {
      executablePath:
        process.env.PLAYWRIGHT_CHROME_PATH || "/opt/google/chrome/chrome",
      args: ["--no-sandbox"],
    },
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev",
    url: baseUrl,
    reuseExistingServer: false,
    env: {
      STORAGE_MODE: "mock",
      MOCK_DATA_FILE: ".local/browser-" + Date.now() + ".json",
      APP_ORIGIN: baseUrl,
      PORT: port,
      AI_API_URL: "",
      AI_API_KEY: "",
      CSRF_SECRET: randomBytes(32).toString("hex"),
      ADMIN_PASSWORD_HASH:
        "scrypt$32768$8$3$" +
        salt.toString("hex") +
        "$" +
        scryptSync(password, salt, 64, {
          N: 32768,
          r: 8,
          p: 3,
          maxmem: 64 * 1024 * 1024,
        }).toString("hex"),
    },
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 1000 } } },
    {
      name: "mobile",
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
});
