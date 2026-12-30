import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "../../support/fixtures.js";
import { sitePages } from "../../support/constants.js";
import { openAccessibilityPanel, openMenu, openStatement, selectors, setAccessibility } from "../../support/page-helpers.js";
import { fillContactForm, submitContactForm } from "../../support/contact-form-helpers.js";
import { prepareMeasuredSite } from "../../support/measurement-helpers.js";

const wcagTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const viewports = [
   { name: "desktop", width: 1280, height: 720 },
   { name: "phone 390", width: 390, height: 844 }
];

function summarize(violations) {
   return violations.map(violation => ({
      rule: violation.id,
      impact: violation.impact,
      help: violation.help,
      targets: violation.nodes.slice(0, 6).map(node => node.target.join(" "))
   }));
}

async function findViolationsInNormalMode(page) {
   const withoutContrast = await new AxeBuilder({ page }).withTags(wcagTags).disableRules(["color-contrast"]).analyze();
   const contrastOnly = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
   return [...withoutContrast.violations, ...contrastOnly.violations];
}

async function findViolationsInHighContrast(page) {
   const result = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
   return result.violations;
}

async function enableHighContrast(page) {
   await setAccessibility(page, { options: ["contrast"] });
}

test.describe("requirement 11 - axe on every page in normal colours", () => {
   for (const viewport of viewports) {
      for (const sitePage of sitePages) {
         test(`${sitePage.file} at ${viewport.name} has no wcag a or aa violations`, async ({ page }) => {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await page.goto(sitePage.route);
            await page.evaluate(() => document.fonts.ready);

            expect(summarize(await findViolationsInNormalMode(page))).toEqual([]);
         });
      }
   }
});

test.describe("requirement 11 - axe in interactive states in normal colours", () => {
   for (const viewport of viewports) {
      test(`open menu at ${viewport.name}`, async ({ page }) => {
         await page.setViewportSize({ width: viewport.width, height: viewport.height });
         await page.goto("/index.html");
         await openMenu(page);

         expect(summarize(await findViolationsInNormalMode(page))).toEqual([]);
      });

      test(`open accessibility panel at ${viewport.name}`, async ({ page }) => {
         await page.setViewportSize({ width: viewport.width, height: viewport.height });
         await page.goto("/index.html");
         await openAccessibilityPanel(page);

         expect(summarize(await findViolationsInNormalMode(page))).toEqual([]);
      });

      test(`open accessibility statement at ${viewport.name}`, async ({ page }) => {
         await page.setViewportSize({ width: viewport.width, height: viewport.height });
         await page.goto("/index.html");
         await openStatement(page);

         expect(summarize(await findViolationsInNormalMode(page))).toEqual([]);
      });

      test(`contact form showing validation errors at ${viewport.name}`, async ({ page }) => {
         await page.setViewportSize({ width: viewport.width, height: viewport.height });
         await page.goto("/contact.html");
         await submitContactForm(page);
         await expect(page.locator("#full-name-error")).not.toHaveText("");

         expect(summarize(await findViolationsInNormalMode(page))).toEqual([]);
      });

      test(`contact form showing the not-sent notice at ${viewport.name}`, async ({ page }) => {
         await page.setViewportSize({ width: viewport.width, height: viewport.height });
         await page.goto("/contact.html");
         await fillContactForm(page);
         await submitContactForm(page);
         await expect(page.locator(selectors.formStatus)).toBeVisible();

         expect(summarize(await findViolationsInNormalMode(page))).toEqual([]);
      });

      test(`cookie banner at ${viewport.name}`, async ({ page }) => {
         await prepareMeasuredSite(page);
         await page.setViewportSize({ width: viewport.width, height: viewport.height });
         await page.goto("/index.html");
         await expect(page.locator(selectors.cookieBanner)).toBeVisible();

         expect(summarize(await findViolationsInNormalMode(page))).toEqual([]);
      });

      test(`services page with a selected card at ${viewport.name}`, async ({ page }) => {
         await page.setViewportSize({ width: viewport.width, height: viewport.height });
         await page.goto("/services.html");
         await page.locator('.service-card[data-service="exempt"] h2').click();

         expect(summarize(await findViolationsInNormalMode(page))).toEqual([]);
      });

      test(`faq page with every answer open at ${viewport.name}`, async ({ page }) => {
         await page.setViewportSize({ width: viewport.width, height: viewport.height });
         await page.goto("/faq.html");
         for (const summary of await page.locator(".faq summary").all()) {
            if (!(await summary.evaluate(element => element.parentElement.open))) await summary.click();
         }

         expect(summarize(await findViolationsInNormalMode(page))).toEqual([]);
      });
   }
});

test.describe("requirement 11 - axe in high contrast mode with no exclusions", () => {
   for (const viewport of viewports) {
      for (const sitePage of sitePages) {
         test(`${sitePage.file} at ${viewport.name}`, async ({ page }) => {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await page.goto("/index.html");
            await enableHighContrast(page);
            await page.goto(sitePage.route);
            await page.evaluate(() => document.fonts.ready);

            expect(summarize(await findViolationsInHighContrast(page))).toEqual([]);
         });
      }

      test(`open menu in high contrast at ${viewport.name}`, async ({ page }) => {
         await page.setViewportSize({ width: viewport.width, height: viewport.height });
         await page.goto("/index.html");
         await enableHighContrast(page);
         await openMenu(page);

         expect(summarize(await findViolationsInHighContrast(page))).toEqual([]);
      });

      test(`open accessibility panel in high contrast at ${viewport.name}`, async ({ page }) => {
         await page.setViewportSize({ width: viewport.width, height: viewport.height });
         await page.goto("/index.html");
         await enableHighContrast(page);
         await openAccessibilityPanel(page);

         expect(summarize(await findViolationsInHighContrast(page))).toEqual([]);
      });

      test(`open accessibility statement in high contrast at ${viewport.name}`, async ({ page }) => {
         await page.setViewportSize({ width: viewport.width, height: viewport.height });
         await page.goto("/index.html");
         await enableHighContrast(page);
         await openStatement(page);

         expect(summarize(await findViolationsInHighContrast(page))).toEqual([]);
      });

      test(`contact form errors in high contrast at ${viewport.name}`, async ({ page }) => {
         await page.setViewportSize({ width: viewport.width, height: viewport.height });
         await page.goto("/index.html");
         await enableHighContrast(page);
         await page.goto("/contact.html");
         await submitContactForm(page);
         await expect(page.locator("#full-name-error")).not.toHaveText("");

         expect(summarize(await findViolationsInHighContrast(page))).toEqual([]);
      });

      test(`cookie banner in high contrast at ${viewport.name}`, async ({ page }) => {
         await prepareMeasuredSite(page);
         await page.setViewportSize({ width: viewport.width, height: viewport.height });
         await page.goto("/index.html");
         await enableHighContrast(page);
         await expect(page.locator(selectors.cookieBanner)).toBeVisible();

         expect(summarize(await findViolationsInHighContrast(page))).toEqual([]);
      });

      test(`services page with a selected card in high contrast at ${viewport.name}`, async ({ page }) => {
         await page.setViewportSize({ width: viewport.width, height: viewport.height });
         await page.goto("/index.html");
         await enableHighContrast(page);
         await page.goto("/services.html");
         await page.locator('.service-card[data-service="company"] h2').click();

         expect(summarize(await findViolationsInHighContrast(page))).toEqual([]);
      });
   }
});
