import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { siteRoot, googleAnalyticsMeasurementId } from "../../support/constants.js";
import { readSiteConfig } from "../../support/sync-helpers.js";

const scriptsDirectory = path.join(siteRoot, "js");

function readScriptSources() {
   return fs.readdirSync(scriptsDirectory)
      .filter(fileName => fileName.endsWith(".js"))
      .map(fileName => ({ fileName, source: fs.readFileSync(path.join(scriptsDirectory, fileName), "utf8") }));
}

test.describe("google analytics - shipped site configuration", () => {
   test("js/site-config.js holds the Google Analytics measurement id", () => {
      const siteConfig = readSiteConfig(siteRoot);

      expect(siteConfig.googleAnalyticsId).toBe(googleAnalyticsMeasurementId);
   });

   test("the measurement id has the shape of a Google Analytics 4 id", () => {
      const siteConfig = readSiteConfig(siteRoot);

      expect(siteConfig.googleAnalyticsId).toMatch(/^G-[A-Z0-9]{6,}$/);
   });

   test("js/site-config.js no longer has a googleTagManagerId property", () => {
      const siteConfig = readSiteConfig(siteRoot);

      expect(Object.keys(siteConfig)).not.toContain("googleTagManagerId");
   });
});

test.describe("google analytics - no leftover Tag Manager code", () => {
   test("no script under js/ mentions googleTagManagerId", () => {
      const mentions = readScriptSources().filter(script => script.source.includes("googleTagManagerId")).map(script => script.fileName);

      expect(mentions).toEqual([]);
   });

   test("no script under js/ loads gtm.js or holds a GTM container id", () => {
      const mentions = readScriptSources().filter(script => /gtm\.js|GTM-[A-Z0-9]+|gtm\.start/.test(script.source)).map(script => script.fileName);

      expect(mentions).toEqual([]);
   });
});
