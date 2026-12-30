import { defineConfig, devices } from "@playwright/test";
import { serverOrigin, serverPort, testsDirectory } from "./support/constants.js";

const phoneProject = {
   name: "phone",
   testDir: "./specs/phone",
   workers: 1,
   fullyParallel: false
};

export default defineConfig({
   testDir: "./specs",
   outputDir: "./test-results",
   timeout: 90000,
   expect: { timeout: 8000 },
   fullyParallel: true,
   workers: Number(process.env.TEST_WORKERS || 2),
   retries: 0,
   reporter: [
      ["list"],
      ["json", { outputFile: "./test-results/results.json" }],
      ["html", { open: "never", outputFolder: "./report" }]
   ],
   use: {
      baseURL: serverOrigin,
      locale: "he-IL",
      timezoneId: "Asia/Jerusalem",
      serviceWorkers: "block",
      trace: "retain-on-failure"
   },
   projects: [
      {
         name: "static",
         testDir: "./specs/static",
         use: { ...devices["Desktop Chrome"] }
      },
      {
         name: "edge",
         testDir: "./specs/browser",
         use: { ...devices["Desktop Edge"], channel: "msedge" }
      },
      {
         name: "webkit",
         testDir: "./specs/browser",
         use: { ...devices["Desktop Safari"] }
      },
      ...(process.env.PHONE_SERIAL ? [phoneProject] : [])
   ],
   webServer: {
      command: "node server/start-server.mjs",
      cwd: testsDirectory,
      url: `${serverOrigin}/__health`,
      env: { SITE_TEST_PORT: String(serverPort) },
      reuseExistingServer: false,
      timeout: 20000
   }
});
