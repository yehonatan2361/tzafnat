import { test, expect } from "../../support/fixtures.js";
import { selectors } from "../../support/page-helpers.js";

const ovalToService = [
   { label: "חברה", service: "company" },
   { label: "עוסק מורשה", service: "licensed" },
   { label: "עוסק פטור", service: "exempt" }
];

const viewports = [
   { name: "desktop", width: 1366, height: 768 },
   { name: "phone", width: 390, height: 844 }
];

function cardOf(page, service) {
   return page.locator(`.service-card[data-service="${service}"]`);
}

async function selectedServices(page) {
   return page.locator(".service-card.is-selected").evaluateAll(cards => cards.map(card => card.dataset.service));
}

async function snapshotCard(page, service) {
   return cardOf(page, service).evaluate(card => {
      const rect = card.getBoundingClientRect();
      return {
         x: rect.x,
         y: rect.y,
         width: rect.width,
         height: rect.height,
         opacity: getComputedStyle(card).opacity,
         text: card.innerText.replace(/\s+/g, " ").trim()
      };
   });
}

test.describe("requirement 5 - ovals on the home page", () => {
   test("home page offers three ovals in the mockup order", async ({ page }) => {
      await page.goto("/index.html");

      const labels = await page.locator(".ovals a").allInnerTexts();

      expect(labels.map(label => label.trim())).toEqual(ovalToService.map(oval => oval.label));
   });

   for (const { label, service } of ovalToService) {
      test(`the "${label}" oval leads to services with the ${service} card selected`, async ({ page }) => {
         await page.goto("/index.html");

         await page.locator(".ovals").getByRole("link", { name: label, exact: true }).click();

         await expect(page.locator("body")).toHaveAttribute("data-page", "services");
         await expect(cardOf(page, service)).toHaveClass(/is-selected/);
         expect(await selectedServices(page)).toEqual([service]);
      });
   }
});

test.describe("requirement 5 - toggling service cards", () => {
   test.beforeEach(async ({ page }) => {
      await page.goto("/services.html");
   });

   test("no card is selected on arrival without a choice", async ({ page }) => {
      expect(await selectedServices(page)).toEqual([]);
   });

   test("there are exactly three cards with the three service keys", async ({ page }) => {
      const services = await page.locator(selectors.serviceCard).evaluateAll(cards => cards.map(card => card.dataset.service));

      expect(services).toEqual(["company", "licensed", "exempt"]);
   });

   test("clicking a card heading selects it", async ({ page }) => {
      await cardOf(page, "licensed").locator("h2").click();

      expect(await selectedServices(page)).toEqual(["licensed"]);
   });

   test("clicking the card text selects it", async ({ page }) => {
      await cardOf(page, "company").locator("p").first().click();

      expect(await selectedServices(page)).toEqual(["company"]);
   });

   test("only one card stays selected when another is clicked", async ({ page }) => {
      await cardOf(page, "company").locator("h2").click();
      await cardOf(page, "exempt").locator("h2").click();

      expect(await selectedServices(page)).toEqual(["exempt"]);
   });

   test("clicking the selected card again deselects it", async ({ page }) => {
      await cardOf(page, "licensed").locator("h2").click();
      await cardOf(page, "licensed").locator("h2").click();

      expect(await selectedServices(page)).toEqual([]);
   });

   test("the heading button reports the selection with aria-pressed", async ({ page }) => {
      const headingButton = cardOf(page, "company").locator("h2 button");

      await expect(headingButton).toHaveAttribute("aria-pressed", "false");
      await headingButton.click();
      await expect(headingButton).toHaveAttribute("aria-pressed", "true");
      await headingButton.click();
      await expect(headingButton).toHaveAttribute("aria-pressed", "false");
   });

   test("a card can be selected with the keyboard", async ({ page }) => {
      await cardOf(page, "licensed").locator("h2 button").focus();

      await page.keyboard.press("Enter");

      expect(await selectedServices(page)).toEqual(["licensed"]);
   });
});

test.describe("requirement 5 - unselected cards stay untouched", () => {
   for (const viewport of viewports) {
      for (const selectedService of ["company", "licensed", "exempt"]) {
         test(`selecting ${selectedService} at ${viewport.name} keeps the other cards identical`, async ({ page }) => {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await page.goto("/services.html");
            const others = ["company", "licensed", "exempt"].filter(service => service !== selectedService);
            const before = {};
            for (const other of others) before[other] = await snapshotCard(page, other);

            await cardOf(page, selectedService).locator("h2").click();
            await page.waitForTimeout(500);

            for (const other of others) {
               const after = await snapshotCard(page, other);
               expect(after.text, `${other} text`).toBe(before[other].text);
               expect(after.opacity, `${other} opacity`).toBe(before[other].opacity);
               for (const dimension of ["x", "y", "width", "height"]) {
                  expect(after[dimension], `${other} ${dimension}`).toBeCloseTo(before[other][dimension], 0);
               }
            }
         });
      }
   }
});

test.describe("requirement 5 - link inside the exempt card", () => {
   test("leads to the contact page", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/services.html");
      await cardOf(page, "exempt").locator("h2").click();

      await cardOf(page, "exempt").locator("a").click();

      await expect(page.locator("body")).toHaveAttribute("data-page", "contact");
   });

   test("leads to the contact page on desktop", async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto("/services.html");

      await cardOf(page, "exempt").locator("a").click();

      await expect(page.locator("body")).toHaveAttribute("data-page", "contact");
   });

   test("does not toggle the card when clicked on desktop", async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.goto("/services.html");
      await page.evaluate(() => document.addEventListener("click", event => event.preventDefault(), true));

      await cardOf(page, "exempt").locator("a").click();

      expect(await selectedServices(page)).toEqual([]);
   });

   test("does not deselect the card when clicked on a phone", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/services.html");
      await cardOf(page, "exempt").locator("h2").click();
      await page.evaluate(() => document.addEventListener("click", event => event.preventDefault(), true));

      await cardOf(page, "exempt").locator("a").click();

      expect(await selectedServices(page)).toEqual(["exempt"]);
   });
});
