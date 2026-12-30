import { test, expect } from "../../support/fixtures.js";
import { cookieBanner, prepareMeasuredSite, refuseCookies } from "../../support/measurement-helpers.js";

const map = page => page.locator("#contact-map iframe");
const mapRequests = network => network.requests.filter(request => new URL(request.url).pathname.startsWith("/maps"));

test.describe("contact map loads without any cookie choice", () => {
   test.beforeEach(async ({ page }) => {
      await prepareMeasuredSite(page);
      await page.goto("/contact.html");
   });

   async function expectMap(page, network) {
      await page.locator("#contact-map").scrollIntoViewIfNeeded();
      await expect(map(page)).toBeVisible();
      await expect.poll(() => mapRequests(network).length).toBe(1);
      await expect(page.locator("#contact-map button")).toHaveCount(0);
   }

   test("the map is shown while the cookie banner is open and nothing is measured", async ({ page, network }) => {
      await expect.poll(() => mapRequests(network).length).toBe(1);
      await expect(cookieBanner(page)).toBeVisible();
      await expectMap(page, network);
      expect(network.googleMeasurementRequests()).toEqual([]);
   });

   test("the map is shown after a refusal", async ({ page, network }) => {
      network.reset();
      await refuseCookies(page);
      await expectMap(page, network);
      expect(network.googleMeasurementRequests()).toEqual([]);
   });

   for (const width of [320, 390, 1280]) {
      test(`the map and the banner fit at ${width}px`, async ({ page }) => {
         await page.setViewportSize({ width, height: 800 });
         expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
         expect(await cookieBanner(page).evaluate(banner => banner.scrollHeight - banner.clientHeight)).toBeLessThanOrEqual(1);
      });
   }
});

test.describe("home page map preload", () => {
   test("waits for continued use", async ({ page, network }) => {
      await prepareMeasuredSite(page);
      await page.goto("/index.html");
      await page.waitForTimeout(700);
      expect(mapRequests(network)).toEqual([]);

      await page.mouse.move(400, 300);
      await page.mouse.wheel(0, 300);
      await expect.poll(() => mapRequests(network).length).toBe(1);
   });
});
