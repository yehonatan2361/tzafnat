import { test, expect } from "../../support/fixtures.js";
import { installPausedClock, selectors, setAccessibility } from "../../support/page-helpers.js";
import { acceptCookies, prepareMeasuredSite } from "../../support/measurement-helpers.js";
import {
   contrastRatio,
   isCloseToColor,
   measureRenderedTextContrast,
   measureTextOverBackgroundPixels,
   minimumLargeTextRatio,
   minimumNonTextRatio,
   minimumNormalTextRatio,
   readComputedColors
} from "../../support/contrast-helpers.js";

test.use({ actionTimeout: 5000 });

const desktopViewport = { name: "desktop", width: 1280, height: 720 };
const phoneViewport = { name: "phone 390", width: 390, height: 844 };
const widestCarouselViewport = { name: "narrow window 800", width: 800, height: 720 };
const compactPhoneViewport = { name: "compact phone 390x600", width: 390, height: 600 };
const approvedButtonBackground = [184, 85, 0];
const white = [255, 255, 255];
const approvedContactHeadingColor = [255, 217, 160];

const track = page => page.locator(selectors.testimonialTrack);

async function openPage(page, route, viewport) {
   await page.setViewportSize({ width: viewport.width, height: viewport.height });
   await page.goto(route);
   await page.evaluate(() => document.fonts.ready);
   await page.mouse.move(2, 2);
}

test.describe("item 2 - orange buttons", () => {
   const buttonTargets = [
      { name: "home call to action", route: "/index.html", selector: ".home-hero .cta", setup: "plain" },
      { name: "contact submit button", route: "/contact.html", selector: "#contact-form .cta", setup: "plain" },
      { name: "privacy cookie settings button", route: "/privacy.html", selector: "[data-measurement-toggle]", setup: "after-accepting-cookies" },
      { name: "404 back to home button", route: "/404.html", selector: ".cta", setup: "plain" },
      { name: "cookie banner accept button", route: "/index.html", selector: `${selectors.cookieBanner} ${selectors.cookieAccept}`, setup: "measured" }
   ];

   async function openButtonTarget(page, network, target) {
      if (target.setup !== "plain") await prepareMeasuredSite(page);
      if (target.setup === "after-accepting-cookies") {
         await openPage(page, "/index.html", desktopViewport);
         await acceptCookies(page, network);
      }
      await openPage(page, target.route, desktopViewport);
      const button = page.locator(target.selector).first();
      await expect(button).toBeVisible();
      const documentHeight = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width: desktopViewport.width, height: documentHeight });
      return button;
   }

   for (const target of buttonTargets) {
      test.describe(target.name, () => {
         test("has the darker orange background with white text", async ({ page, network }) => {
            const button = await openButtonTarget(page, network, target);

            const colors = await readComputedColors(button);

            expect(colors.backgroundColor.slice(0, 3)).toEqual(approvedButtonBackground);
            expect(colors.color.slice(0, 3)).toEqual(white);
         });

         test("shows its text with a contrast of at least 4.5 at rest", async ({ page, network }) => {
            const button = await openButtonTarget(page, network, target);

            const measurement = await measureRenderedTextContrast(page, button);

            expect(measurement.ratio).toBeGreaterThanOrEqual(minimumNormalTextRatio);
         });

         test("shows its text with a contrast of at least 4.5 while hovered", async ({ page, network }) => {
            const button = await openButtonTarget(page, network, target);
            await button.hover();

            const measurement = await measureRenderedTextContrast(page, button);

            expect(measurement.ratio).toBeGreaterThanOrEqual(minimumNormalTextRatio);
         });
      });
   }

   test.describe("home oval links on hover", () => {
      const ovalCount = 3;

      for (let index = 0; index < ovalCount; index += 1) {
         test(`oval ${index + 1} shows white text on the darker orange with a contrast of at least 4.5`, async ({ page }) => {
            await openPage(page, "/index.html", desktopViewport);
            const oval = page.locator(".ovals a").nth(index);
            await oval.hover();

            const measurement = await measureRenderedTextContrast(page, oval);

            expect(isCloseToColor(measurement.backgroundColor, approvedButtonBackground)).toBe(true);
            expect(isCloseToColor(measurement.textColor, white)).toBe(true);
            expect(measurement.ratio).toBeGreaterThanOrEqual(minimumNormalTextRatio);
         });
      }
   });

   test.describe("faq open question icon", () => {
      test("has an icon colour that contrasts with its background by at least 3", async ({ page }) => {
         await openPage(page, "/faq.html", desktopViewport);
         await page.locator(".faq summary").first().click();
         const icon = page.locator(".faq details[open] summary svg").first();
         await expect(icon).toBeVisible();

         const colors = await readComputedColors(icon);

         expect(colors.backgroundColor[3]).toBe(1);
         expect(contrastRatio(colors.color, colors.backgroundColor)).toBeGreaterThanOrEqual(minimumNonTextRatio);
      });

      test("keeps that contrast after another question is opened", async ({ page }) => {
         await openPage(page, "/faq.html", desktopViewport);
         const secondSummary = page.locator(".faq details").nth(1).locator("summary");
         await secondSummary.click();
         const icon = page.locator(".faq details").nth(1).locator("summary svg");

         const colors = await readComputedColors(icon);

         expect(colors.backgroundColor[3]).toBe(1);
         expect(contrastRatio(colors.color, colors.backgroundColor)).toBeGreaterThanOrEqual(minimumNonTextRatio);
      });
   });
});

test.describe("item 3 - contact heading", () => {
   const headingViewports = [desktopViewport, phoneViewport, compactPhoneViewport];

   test("has the light orange heading colour", async ({ page }) => {
      await openPage(page, "/contact.html", desktopViewport);

      const colors = await readComputedColors(page.locator(".contact-hero h1"));

      expect(colors.color.slice(0, 3)).toEqual(approvedContactHeadingColor);
   });

   for (const viewport of headingViewports) {
      test(`has a contrast of at least 3 against every pixel behind it at ${viewport.name}`, async ({ page }) => {
         await openPage(page, "/contact.html", viewport);
         if (viewport === compactPhoneViewport) await expect(page.locator("body")).toHaveClass(/is-compact-contact/);

         const measurement = await measureTextOverBackgroundPixels(page, page.locator(".contact-hero h1"));

         expect(measurement.sampledPixels).toBeGreaterThan(0);
         expect(measurement.minimumRatio, `worst background ${measurement.worstBackground}`).toBeGreaterThanOrEqual(minimumLargeTextRatio);
      });
   }
});

test.describe("item 12 - hero texture", () => {
   const viewports = [desktopViewport, phoneViewport];
   const smallHeroTexts = [
      { name: "home lead line", route: "/index.html", selector: ".home-hero .hero-lead" },
      { name: "contact second line", route: "/contact.html", selector: ".contact-hero .line-two" },
      { name: "contact third line", route: "/contact.html", selector: ".contact-hero .line-three" }
   ];
   const heroHeadings = [
      { name: "home", route: "/index.html" },
      { name: "services", route: "/services.html" },
      { name: "faq", route: "/faq.html" }
   ];

   for (const text of smallHeroTexts) {
      test(`${text.name} is white`, async ({ page }) => {
         await openPage(page, text.route, desktopViewport);

         const colors = await readComputedColors(page.locator(text.selector));

         expect(colors.color.slice(0, 3)).toEqual(white);
      });

      for (const viewport of viewports) {
         test(`${text.name} has a contrast of at least 4.5 against every pixel behind it at ${viewport.name}`, async ({ page }) => {
            await openPage(page, text.route, viewport);

            const measurement = await measureTextOverBackgroundPixels(page, page.locator(text.selector));

            expect(measurement.sampledPixels).toBeGreaterThan(0);
            expect(measurement.minimumRatio, `worst background ${measurement.worstBackground}`).toBeGreaterThanOrEqual(minimumNormalTextRatio);
         });
      }
   }

   for (const viewport of viewports) {
      test(`home oval links are white with a contrast of at least 4.5 against every pixel behind them at ${viewport.name}`, async ({ page }) => {
         await openPage(page, "/index.html", viewport);
         const ovals = page.locator(".ovals a");
         await expect(ovals).toHaveCount(3);

         for (let index = 0; index < 3; index += 1) {
            const oval = ovals.nth(index);
            const colors = await readComputedColors(oval);
            const measurement = await measureTextOverBackgroundPixels(page, oval);

            expect(colors.color.slice(0, 3), `oval ${index + 1} colour`).toEqual(white);
            expect(measurement.minimumRatio, `oval ${index + 1} worst background ${measurement.worstBackground}`).toBeGreaterThanOrEqual(minimumNormalTextRatio);
         }
      });
   }

   for (const heading of heroHeadings) {
      for (const viewport of viewports) {
         test(`${heading.name} hero heading keeps a contrast of at least 3 against every pixel behind it at ${viewport.name}`, async ({ page }) => {
            await openPage(page, heading.route, viewport);

            const measurement = await measureTextOverBackgroundPixels(page, page.locator(".hero h1"));

            expect(measurement.sampledPixels).toBeGreaterThan(0);
            expect(measurement.minimumRatio, `worst background ${measurement.worstBackground}`).toBeGreaterThanOrEqual(minimumLargeTextRatio);
         });
      }
   }
});

async function readScrollMagnitude(page) {
   return track(page).evaluate(element => Math.abs(element.scrollLeft));
}

async function openHomeWithPausedClock(page, { viewport = phoneViewport, reducedMotion = false } = {}) {
   if (reducedMotion) await page.emulateMedia({ reducedMotion: "reduce" });
   await page.setViewportSize({ width: viewport.width, height: viewport.height });
   await installPausedClock(page);
   await page.goto("/index.html");
   await page.evaluate(() => document.fonts.ready);
   await track(page).scrollIntoViewIfNeeded();
}

async function runClockAndSettle(page, milliseconds) {
   await page.clock.runFor(milliseconds);
   await page.waitForTimeout(1200);
}

async function releaseMouseAndFocus(page) {
   await page.mouse.move(2, 2);
   await page.evaluate(() => document.activeElement?.blur());
}

test.describe("item 5 - testimonials without visible controls", () => {
   for (const viewport of [desktopViewport, phoneViewport]) {
      test(`shows no carousel buttons in the testimonials at ${viewport.name}`, async ({ page }) => {
         await openPage(page, "/index.html", viewport);

         await expect(track(page)).toBeVisible();
         await expect(page.locator("section.testimonials").locator("button:not(.testimonial-toggle)")).toHaveCount(0);
      });
   }

   for (const viewport of [widestCarouselViewport, phoneViewport]) {
      test(`stops the automatic advance with the stop-animations option at ${viewport.name}`, async ({ page }) => {
         await openHomeWithPausedClock(page, { viewport });
         await releaseMouseAndFocus(page);
         const start = await readScrollMagnitude(page);
         await runClockAndSettle(page, 7000);
         const afterAdvance = await readScrollMagnitude(page);
         expect(afterAdvance).toBeGreaterThan(start + 20);

         await setAccessibility(page, { options: ["motion"] });
         await releaseMouseAndFocus(page);
         const beforeWaiting = await readScrollMagnitude(page);
         await runClockAndSettle(page, 30000);

         expect(await readScrollMagnitude(page)).toBe(beforeWaiting);
      });
   }
});
