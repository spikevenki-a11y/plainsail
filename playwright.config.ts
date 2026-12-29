import { defineConfig, devices } from "@playwright/test";

// Load .env.local for the DB helper and the server (Node 22+)
try { process.loadEnvFile(".env.local"); } catch {}
const PORT = Number(process.env.E2E_PORT ?? 3100); // set it, with its own DATABASE_URL, to run parts side by side

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1, // one shared, freshly seeded database
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["json", { outputFile: "test-results/results.json" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: { executablePath: process.env.CHROME_PATH ?? (process.env.CI ? undefined : "/usr/bin/google-chrome"), args: ["--no-sandbox"] },
  },
  projects: [{ name: "chrome-desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: true,
    timeout: 60_000,
    // test-only Stripe values: signatures are verified locally; outbound Stripe calls fail (F11-E1)
    env: { STRIPE_WEBHOOK_SECRET: "whsec_test_local", STRIPE_SECRET_KEY: "sk_test_dummy", STRIPE_PRICE_TEAM: "price_test", EMAIL_TRANSPORT: "outbox" },
  },
});
