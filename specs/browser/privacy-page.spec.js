import { test, expect } from "../../support/fixtures.js";
import { phoneHref, emailHref } from "../../support/constants.js";
import { approvedPrivacyPolicy, privacyHeadings } from "../../support/spec-data.js";
import { normalizeText } from "../../support/page-helpers.js";
import { prepareMeasuredSite } from "../../support/measurement-helpers.js";

const cookiesHeading = "עוגיות וכלי מדידה";

test.describe("requirement 4 - privacy page text", () => {
   test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto("/privacy.html");
   });

   test("states the three year copy at Web3Forms and no longer the thirty day copy", async ({ page }) => {
      const siteText = normalizeText(await page.locator("main").innerText());

      expect(siteText).toContain("Web3Forms שומר עותק של כל פנייה למשך 3 שנים. מחיקה אוטומטית עשויה להימשך עוד כמה ימים.");
      expect(siteText).not.toContain("30 יום");
   });

   test("keeps the unlimited retention sentence for the office mailbox", async ({ page }) => {
      const siteText = normalizeText(await page.locator("main").innerText());

      expect(siteText).toContain("ונשמרות בה ללא הגבלת זמן.");
   });

   test("has no placeholder text and no highlighted mark", async ({ page }) => {
      const siteText = normalizeText(await page.locator("main").innerText());

      expect(siteText).not.toContain("[להשלמה");
      await expect(page.locator("main mark")).toHaveCount(0);
   });

   test("shows the six headings as h2 inside the prose block", async ({ page }) => {
      await expect(page.locator("main .prose h2")).toHaveText(privacyHeadings);
   });

   test("puts the items of every heading in a list directly after it", async ({ page }) => {
      const sections = await page.locator("main .prose h2").evaluateAll(headings => headings.map(heading => ({
         heading: heading.textContent.trim(),
         nextTag: heading.nextElementSibling ? heading.nextElementSibling.tagName.toLowerCase() : null,
         items: heading.nextElementSibling ? [...heading.nextElementSibling.querySelectorAll(":scope > li")].map(item => item.textContent.replace(/\s+/g, " ").trim()) : []
      })));

      expect(sections.map(section => section.nextTag)).toEqual(sections.map(() => "ul"));
      expect(sections.map(section => section.items.length)).toEqual(approvedPrivacyPolicy.sections.map(section => section.items.length));
   });

   test("every list item has the approved text character for character", async ({ page }) => {
      const itemTexts = await page.locator("main .prose h2").evaluateAll(headings => headings.map(heading => [...heading.nextElementSibling.querySelectorAll(":scope > li")].map(item => item.textContent.replace(/\s+/g, " ").trim())));

      expect(itemTexts).toEqual(approvedPrivacyPolicy.sections.map(section => section.items));
   });

   test("opens with the intro paragraph and ends with the update date in small text", async ({ page }) => {
      const prose = page.locator("main .prose");

      await expect(prose.locator(":scope > p").first()).toHaveText(approvedPrivacyPolicy.intro);
      await expect(prose.locator(":scope > p").last().locator("small")).toHaveText(approvedPrivacyPolicy.closing);
   });

   test("shows bullets for the list items", async ({ page }) => {
      await expect(page.locator("main .prose ul").first()).toBeVisible();
      const listStyle = await page.locator("main .prose ul").first().evaluate(list => ({
         type: getComputedStyle(list).listStyleType,
         padding: parseFloat(getComputedStyle(list).paddingInlineStart)
      }));

      expect(listStyle.type).not.toBe("none");
      expect(listStyle.padding).toBeGreaterThan(0);
   });
});

test.describe("requirement 4 - contact links in the policy", () => {
   test.beforeEach(async ({ page }) => {
      await page.goto("/privacy.html");
   });

   test("the phone is one tel link with a left-to-right number and the privacy_page tracking", async ({ page }) => {
      const phoneLink = page.locator('main .prose a[href^="tel:"]');

      await expect(phoneLink).toHaveCount(1);
      await expect(phoneLink).toHaveAttribute("href", phoneHref);
      await expect(phoneLink.locator('bdi[dir="ltr"]')).toHaveText("050-8858483");
      await expect(phoneLink).toHaveAttribute("data-track-event", "phone_click");
      await expect(phoneLink).toHaveAttribute("data-track-location", "privacy_page");
   });

   test("the email is one mailto link with the privacy_page tracking", async ({ page }) => {
      const emailLink = page.locator('main .prose a[href^="mailto:"]');

      await expect(emailLink).toHaveCount(1);
      await expect(emailLink).toHaveAttribute("href", emailHref);
      await expect(emailLink).toHaveText("tzafnatduchan@gmail.com");
      await expect(emailLink).toHaveAttribute("data-track-event", "email_click");
      await expect(emailLink).toHaveAttribute("data-track-location", "privacy_page");
   });
});

test.describe("requirement 4 - cookie settings button on the page", () => {
   test("exists once inside the prose block, after the cookies heading, and is hidden without a measurement id", async ({ page }) => {
      await page.goto("/privacy.html");

      await expect(page.locator("main .prose [data-measurement-toggle]")).toHaveCount(1);
      await expect(page.locator("[data-measurement-toggle]")).toBeHidden();
      const isAfterCookiesHeading = await page.evaluate(headingText => {
         const heading = [...document.querySelectorAll("main .prose h2")].find(candidate => candidate.textContent.trim() === headingText);
         const button = document.querySelector("[data-measurement-toggle]");
         return Boolean(heading && button && heading.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING);
      }, cookiesHeading);
      expect(isAfterCookiesHeading).toBe(true);
   });

   test("is shown on the page when a measurement id is configured", async ({ page }) => {
      await prepareMeasuredSite(page);
      await page.goto("/privacy.html");

      await expect(page.locator("[data-measurement-toggle]")).toBeVisible();
   });
});
