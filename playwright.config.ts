import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against the built app (docs/), with the Claude API and the microphone replaced by fakes.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: "http://localhost:4173", ...devices["Pixel 7"], trace: "off" },
  webServer: { command: "npm run preview", url: "http://localhost:4173", reuseExistingServer: true },
});
