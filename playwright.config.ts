import { defineConfig } from "@playwright/test";
import "dotenv/config";
if (
  !["localhost", "127.0.0.1"].includes(
    new URL(process.env.DATABASE_URL!).hostname,
  )
)
  throw Error("Use disposable local Postgres");
const baseURL = "http://localhost:3000";
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 90000,
  use: { baseURL, viewport: { width: 1440, height: 1000 } },
  webServer: {
    command:
      "node -e \"process.env.GOOGLE_GENERATIVE_AI_API_KEY=String(); process.argv.push('next','start','-H','127.0.0.1'); require('next/dist/bin/next')\"",
    url: baseURL,
    env: { BETTER_AUTH_URL: baseURL },
    timeout: 90000,
  },
});
