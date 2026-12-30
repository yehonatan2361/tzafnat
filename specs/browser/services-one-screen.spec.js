import { test, expect } from "../../support/fixtures.js";

const fittingViewports = [
   [360, 560], [360, 640], [375, 667], [393, 659], [393, 740], [430, 780], [600, 700],
   [768, 954], [820, 1180], [960, 600], [1280, 600], [1366, 650], [1536, 730], [1920, 950]
];
const landscapePhones = [[667, 375], [734, 343], [844, 390], [932, 430]];
const services = ["company", "licensed", "exempt"];

function headingButton(page, service) {
   return page.locator(`[data-service="${service}"] h2 button`);
}

function getHiddenHeight(page) {
   return page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
}

async function openServicesPage(page, [width, height]) {
   await page.setViewportSize({ width, height });
   await page.goto("/services.html");
   await page.evaluate(() => document.fonts.ready);
}

test.describe("services page fits one screen", () => {
   for (const viewport of fittingViewports) {
      test(`no scrolling at ${viewport.join("x")}, closed or open`, async ({ page }) => {
         await openServicesPage(page, viewport);
         await expect.poll(() => getHiddenHeight(page)).toBeLessThanOrEqual(0);
         for (const service of services) {
            await headingButton(page, service).press("Enter");
            await expect(page.locator(".is-selected")).toHaveAttribute("data-service", service);
            await expect.poll(() => getHiddenHeight(page)).toBeLessThanOrEqual(0);
         }
      });
   }

   for (const viewport of landscapePhones) {
      test(`landscape phone ${viewport.join("x")} scrolls`, async ({ page }) => {
         await openServicesPage(page, viewport);
         await expect.poll(() => getHiddenHeight(page)).toBeGreaterThan(0);
      });
   }
});

test.describe("floating service card on a phone", () => {
   test.beforeEach(async ({ page }) => {
      await openServicesPage(page, [393, 659]);
      await headingButton(page, "company").press("Enter");
      await expect(page.locator(".is-selected")).toHaveCount(1);
   });

   test("closes with Escape and keeps focus on its button", async ({ page }) => {
      await page.keyboard.press("Escape");
      await expect(page.locator(".is-selected")).toHaveCount(0);
      await expect(headingButton(page, "company")).toBeFocused();
   });

   test("closes when focus moves to a card it covers", async ({ page }) => {
      await headingButton(page, "licensed").focus();
      await expect(page.locator(".is-selected")).toHaveCount(0);
   });

   test("closes with a click outside", async ({ page }) => {
      await page.locator(".hero").click();
      await expect(page.locator(".is-selected")).toHaveCount(0);
   });
});
