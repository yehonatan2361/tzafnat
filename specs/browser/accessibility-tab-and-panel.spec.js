import { test, expect } from "../../support/fixtures.js";
import {
   openAccessibilityPanel,
   openMenu,
   openStatement,
   panelCloseButton,
   readRect,
   rectsOverlap,
   selectors,
   statementCloseButton
} from "../../support/page-helpers.js";

const tab = page => page.locator(selectors.accessibilityTab);
const selectedCards = page => page.locator(`${selectors.serviceCard}.is-selected`);

async function expectButtonClearOfMenuButtonAndContactBar(page) {
   const buttonRect = await readRect(tab(page));
   const toggleRect = await readRect(page.locator(selectors.menuToggle));
   const barRect = await readRect(page.locator(selectors.contactBar));
   expect(rectsOverlap(buttonRect, toggleRect), "button overlaps the menu button").toBe(false);
   expect(rectsOverlap(buttonRect, barRect), "button overlaps the contact bar").toBe(false);
   expect(buttonRect.top, "button above the viewport").toBeGreaterThanOrEqual(0);
   expect(buttonRect.bottom, "button below the viewport").toBeLessThanOrEqual(page.viewportSize().height);
}

async function isFocusConfinedTo(page, containerSelector) {
   return page.evaluate(selector => {
      const active = document.activeElement;
      const isNowhere = !active || active === document.body || active === document.documentElement;
      return isNowhere || Boolean(active.closest(selector));
   }, containerSelector);
}

async function focusedInsidePanel(page) {
   return page.evaluate(() => Boolean(document.activeElement && document.activeElement.closest("#a11y-panel")));
}

const focusedInsideStatementOrHeader = page => isFocusConfinedTo(page, "#statement, header");

test.describe("requirement 8 - accessibility button", () => {
   test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto("/index.html");
   });

   test("is a round button in the header of at least 44px", async ({ page }) => {
      const rect = await readRect(tab(page));

      expect(rect.width).toBeGreaterThanOrEqual(44);
      expect(rect.height).toBeCloseTo(rect.width, 0);
      await expect(page.locator("header .a11y-button")).toHaveCount(1);
   });

   test("has the accessible name for screen readers", async ({ page }) => {
      await expect(page.getByRole("button", { name: "תפריט נגישות" })).toBeVisible();
      await expect(tab(page)).toHaveAttribute("aria-expanded", "false");
      await expect(tab(page)).toHaveAttribute("aria-controls", "a11y-panel");
   });

   test("opens the panel by click", async ({ page }) => {
      await tab(page).click();

      await expect(page.locator(selectors.accessibilityPanel)).toBeVisible();
      await expect(tab(page)).toHaveAttribute("aria-expanded", "true");
   });

   test("opens the panel with Enter", async ({ page }) => {
      await tab(page).focus();

      await page.keyboard.press("Enter");

      await expect(page.locator(selectors.accessibilityPanel)).toBeVisible();
   });

   test("closes the panel on a second click", async ({ page }) => {
      await openAccessibilityPanel(page);

      await tab(page).click();

      await expect(page.locator(selectors.accessibilityPanel)).toBeHidden();
   });

   for (const [width, height] of [[1280, 720], [360, 640]]) {
      test(`stays clear of the menu button and contact bar at ${width} wide`, async ({ page }) => {
         await page.setViewportSize({ width, height });
         await page.reload();

         await expectButtonClearOfMenuButtonAndContactBar(page);
      });
   }
});

test.describe("requirement 8 - accessibility panel open and close", () => {
   test.beforeEach(async ({ page }) => {
      await page.goto("/index.html");
   });

   test("is a dialog named accessibility and moves focus inside when opened", async ({ page }) => {
      await openAccessibilityPanel(page);

      await expect(page.getByRole("dialog", { name: /נגישות/ })).toBeVisible();
      expect(await focusedInsidePanel(page)).toBe(true);
   });

   test("closes with Escape and returns focus to the button", async ({ page }) => {
      await openAccessibilityPanel(page);

      await page.keyboard.press("Escape");

      await expect(page.locator(selectors.accessibilityPanel)).toBeHidden();
      await expect(tab(page)).toBeFocused();
      await expect(tab(page)).toHaveAttribute("aria-expanded", "false");
   });

   test("closes with the close button and returns focus to the button", async ({ page }) => {
      await openAccessibilityPanel(page);

      await panelCloseButton(page).click();

      await expect(page.locator(selectors.accessibilityPanel)).toBeHidden();
      await expect(tab(page)).toBeFocused();
   });

   test("never lets focus reach the page behind while tabbing forward", async ({ page }) => {
      await openAccessibilityPanel(page);

      for (let press = 0; press < 30; press += 1) {
         await page.keyboard.press("Tab");
         expect(await isFocusConfinedTo(page, "#a11y-panel, .a11y-button"), `forward press ${press + 1}`).toBe(true);
      }
   });

   test("never lets focus reach the page behind while tabbing backward", async ({ page }) => {
      await openAccessibilityPanel(page);

      for (let press = 0; press < 30; press += 1) {
         await page.keyboard.press("Shift+Tab");
         expect(await isFocusConfinedTo(page, "#a11y-panel, .a11y-button"), `backward press ${press + 1}`).toBe(true);
      }
   });

   test("every control in the panel has an accessible name", async ({ page }) => {
      await openAccessibilityPanel(page);

      const unnamed = await page.locator("#a11y-panel button").evaluateAll(buttons => buttons
         .filter(button => !(button.getAttribute("aria-label") || button.innerText || "").trim())
         .map(button => button.outerHTML.slice(0, 80)));

      expect(unnamed).toEqual([]);
   });

   test("every option button reports its state with aria-pressed", async ({ page }) => {
      await openAccessibilityPanel(page);

      const states = await page.locator("#a11y-panel [data-option]").evaluateAll(buttons => buttons.map(button => button.getAttribute("aria-pressed")));

      expect(states).toHaveLength(7);
      expect(states.every(state => state === "false")).toBe(true);
   });
});

test.describe("requirement 8 - accessibility statement", () => {
   test("opens from the panel with the header still visible and not covered", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto("/index.html");

      await openStatement(page);

      const headerRect = await readRect(page.locator(selectors.header).first());
      const statementBox = await readRect(page.locator(`${selectors.statement} [role="dialog"]`));
      const headerIsOnTop = await page.evaluate(() => {
         const header = document.querySelector("header");
         const rect = header.getBoundingClientRect();
         const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
         return header.contains(hit);
      });
      expect(headerRect.top).toBeGreaterThanOrEqual(0);
      expect(headerIsOnTop).toBe(true);
      expect(statementBox.top).toBeGreaterThanOrEqual(headerRect.bottom - 1);
   });

   test("is named as a dialog and fills most of the screen below the header", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/index.html");

      await openStatement(page);

      await expect(page.getByRole("dialog", { name: /הצהרת נגישות/ })).toBeVisible();
      const box = await readRect(page.getByRole("dialog", { name: /הצהרת נגישות/ }));
      const headerRect = await readRect(page.locator(selectors.header).first());
      expect(box.width).toBeGreaterThanOrEqual(390 * 0.85);
      expect(box.height).toBeGreaterThanOrEqual((844 - headerRect.bottom) * 0.8);
   });

   test("scrolls only its body while the page and statement title stay put", async ({ page }) => {
      await page.setViewportSize({ width: 800, height: 500 });
      await page.goto("/index.html");
      await openStatement(page);
      const titleBefore = await readRect(page.locator(`${selectors.statement} h2`).first());
      const box = await readRect(page.locator(`${selectors.statement} [role="dialog"]`));
      await page.mouse.move(box.left + box.width / 2, box.top + box.height / 2 + 40);

      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(300);

      const titleAfter = await readRect(page.locator(`${selectors.statement} h2`).first());
      const scrolled = await page.evaluate(() => {
         const scrollable = [...document.querySelectorAll("#statement *")].find(element => element.scrollHeight > element.clientHeight + 1 && ["auto", "scroll"].includes(getComputedStyle(element).overflowY));
         return { pageScrollY: window.scrollY, bodyScrollTop: scrollable ? scrollable.scrollTop : -1, hasScrollableBody: Boolean(scrollable) };
      });
      expect(scrolled.hasScrollableBody).toBe(true);
      expect(scrolled.bodyScrollTop).toBeGreaterThan(0);
      expect(scrolled.pageScrollY).toBe(0);
      expect(titleAfter.top).toBeCloseTo(titleBefore.top, 0);
   });

   test("does not scroll the page behind even after its own content reaches the end", async ({ page }) => {
      await page.setViewportSize({ width: 800, height: 500 });
      await page.goto("/index.html");
      await openStatement(page);
      const box = await readRect(page.locator(`${selectors.statement} [role="dialog"]`));
      await page.mouse.move(box.left + box.width / 2, box.top + box.height / 2 + 40);

      for (let wheelStep = 0; wheelStep < 6; wheelStep += 1) {
         await page.mouse.wheel(0, 1500);
         await page.waitForTimeout(100);
      }

      expect(await page.evaluate(() => window.scrollY)).toBe(0);
   });

   test("closes with the close button, returns focus to an opener and unlocks page scrolling", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto("/index.html");
      await openStatement(page);

      await statementCloseButton(page).click();

      await expect(page.locator(selectors.statement)).toBeHidden();
      await expect(tab(page)).toBeFocused();
      await page.mouse.wheel(0, 400);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
   });

   test("closes with Escape", async ({ page }) => {
      await page.goto("/index.html");
      await openStatement(page);

      await page.keyboard.press("Escape");

      await expect(page.locator(selectors.statement)).toBeHidden();
      await expect(tab(page)).toBeFocused();
   });

   test("closes when clicking outside the statement window", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto("/index.html");
      await openStatement(page);

      await page.mouse.click(10, 380);

      await expect(page.locator(selectors.statement)).toBeHidden();
   });

   test("does not close when clicking inside its text", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto("/index.html");
      await openStatement(page);
      const box = await readRect(page.locator(`${selectors.statement} [role="dialog"]`));

      await page.mouse.click(box.left + box.width / 2, box.top + box.height / 2);

      await expect(page.locator(selectors.statement)).toBeVisible();
   });

   test("never lets focus reach the page content behind the statement", async ({ page }) => {
      await page.goto("/index.html");
      await openStatement(page);

      for (let press = 0; press < 12; press += 1) {
         await page.keyboard.press("Tab");
         expect(await focusedInsideStatementOrHeader(page), `forward press ${press + 1}`).toBe(true);
      }
      for (let press = 0; press < 12; press += 1) {
         await page.keyboard.press("Shift+Tab");
         expect(await focusedInsideStatementOrHeader(page), `backward press ${press + 1}`).toBe(true);
      }
   });

   test("contains the contact phone and email of the accessibility coordinator", async ({ page }) => {
      await page.goto("/index.html");
      await openStatement(page);

      await expect(page.locator(`${selectors.statement} a[href^="tel:"]`)).toHaveCount(1);
      await expect(page.locator(`${selectors.statement} a[href^="mailto:"]`)).toHaveCount(1);
   });
});

test.describe("requirement 8 - tapping outside the open panel on a touch phone", () => {
   test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

   async function findCardPointOutsidePanel(page) {
      return page.evaluate(({ panelSelector, cardSelector, barSelector }) => {
         const panel = document.querySelector(panelSelector).getBoundingClientRect();
         const barTop = document.querySelector(barSelector).getBoundingClientRect().top;
         const linkRects = [...document.querySelectorAll(`${cardSelector} a`)].map(link => link.getBoundingClientRect());
         const margin = 8;
         const isInside = (rect, x, y) => x > rect.left - margin && x < rect.right + margin && y > rect.top - margin && y < rect.bottom + margin;
         for (const card of document.querySelectorAll(cardSelector)) {
            const rect = card.getBoundingClientRect();
            for (let y = rect.top + margin; y < Math.min(rect.bottom, barTop) - margin; y += margin) {
               for (let x = rect.left + margin; x < rect.right - margin; x += margin) {
                  if (!isInside(panel, x, y) && !linkRects.some(link => isInside(link, x, y))) return { x, y, service: card.dataset.service };
               }
            }
         }
         return null;
      }, { panelSelector: selectors.accessibilityPanel, cardSelector: selectors.serviceCard, barSelector: selectors.contactBar });
   }

   async function tapOutsidePanelOnACard(page) {
      await page.goto("/services.html");
      await page.evaluate(() => document.fonts.ready);
      await tab(page).tap();
      await expect(page.locator(selectors.accessibilityPanel)).toBeVisible();
      const point = await findCardPointOutsidePanel(page);
      expect(point, "a card area that the panel does not cover").not.toBeNull();
      await page.touchscreen.tap(point.x, point.y);
      await expect(page.locator(selectors.accessibilityPanel)).toBeHidden();
      await page.waitForTimeout(400);
      return point;
   }

   test("closes the panel and does not open the card under the finger", async ({ page }) => {
      await tapOutsidePanelOnACard(page);

      await expect(selectedCards(page)).toHaveCount(0);
   });

   test("leaves the next tap on a card to open it normally", async ({ page }) => {
      const point = await tapOutsidePanelOnACard(page);

      await page.touchscreen.tap(point.x, point.y);

      await expect(selectedCards(page)).toHaveCount(1);
      await expect(selectedCards(page)).toHaveAttribute("data-service", point.service);
   });

   test("leaves the next finger tap on a card working after a pen press outside closed the panel", async ({ page }) => {
      await page.goto("/services.html");
      await page.evaluate(() => document.fonts.ready);
      await tab(page).tap();
      await expect(page.locator(selectors.accessibilityPanel)).toBeVisible();
      const point = await findCardPointOutsidePanel(page);
      expect(point, "a card area that the panel does not cover").not.toBeNull();
      await page.evaluate(() => document.querySelector("main").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "pen" })));
      await expect(page.locator(selectors.accessibilityPanel)).toBeHidden();

      await page.touchscreen.tap(point.x, point.y);

      await expect(selectedCards(page)).toHaveCount(1);
      await expect(selectedCards(page)).toHaveAttribute("data-service", point.service);
   });
});
