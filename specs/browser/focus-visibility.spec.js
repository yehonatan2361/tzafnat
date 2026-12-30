import { test, expect } from "../../support/fixtures.js";
import { sitePages } from "../../support/constants.js";
import { selectors } from "../../support/page-helpers.js";

const viewports = [
   { name: "desktop", width: 1280, height: 720 },
   { name: "phone 390", width: 390, height: 844 }
];

async function describeFocusedElement(page) {
   return page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body || element === document.documentElement) return null;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const outlineAlpha = (style.outlineColor.match(/[\d.]+/g) || []).map(Number)[3];
      const hasOutline = style.outlineStyle !== "none" && (parseFloat(style.outlineWidth) || 0) > 0 && (outlineAlpha === undefined || outlineAlpha > 0);
      const hasShadow = style.boxShadow !== "none";
      const header = document.querySelector("header").getBoundingClientRect();
      const bar = document.querySelector(".contact-bar").getBoundingClientRect();
      const samplePoints = [[0.5, 0.5], [0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]]
         .map(([fractionX, fractionY]) => [rect.left + rect.width * fractionX, rect.top + rect.height * fractionY])
         .filter(([x, y]) => x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight);
      const isReachableAtSomePoint = samplePoints.some(([x, y]) => {
         const hit = document.elementFromPoint(x, y);
         return Boolean(hit) && (element.contains(hit) || (hit.contains(element) && !["BODY", "HTML", "MAIN"].includes(hit.tagName)));
      });
      if (!window.__walkIds) {
         window.__walkIds = new WeakMap();
         window.__walkCounter = 0;
      }
      if (!window.__walkIds.has(element)) window.__walkIds.set(element, ++window.__walkCounter);
      const classText = typeof element.className === "string" ? element.className.trim().replace(/\s+/g, ".") : "";
      const label = `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}${classText ? `.${classText}` : ""} "${(element.innerText || element.getAttribute("aria-label") || "").trim().slice(0, 24)}"`;
      return {
         label,
         identity: window.__walkIds.get(element),
         hasIndicator: hasOutline || hasShadow,
         hasBox: rect.width > 0 && rect.height > 0,
         isReachableAtSomePoint,
         isInsideIframeElement: element.tagName === "IFRAME",
         overlapsOpenArea: rect.bottom > header.bottom && rect.top < bar.top,
         top: Math.round(rect.top),
         bottom: Math.round(rect.bottom)
      };
   });
}

async function walkWithKey(page, key) {
   const visited = [];
   const seen = new Set();
   for (let press = 0; press < 140; press += 1) {
      await page.keyboard.press(key);
      const description = await describeFocusedElement(page);
      if (!description) {
         if (press > 0) break;
         continue;
      }
      if (seen.has(description.identity)) break;
      seen.add(description.identity);
      visited.push(description);
   }
   return visited;
}

async function walkProgrammatically(page, isBackward) {
   await page.keyboard.press("Shift");
   const total = await page.evaluate(() => {
      const selector = "a[href], button:not([disabled]), input:not([type='hidden']):not([disabled]), textarea:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex='-1'])";
      window.__tabbables = [...document.querySelectorAll(selector)].filter(element => {
         const rect = element.getBoundingClientRect();
         const style = getComputedStyle(element);
         return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && !element.closest("[hidden], [inert]");
      });
      return window.__tabbables.length;
   });
   const visited = [];
   for (let index = 0; index < total; index += 1) {
      const position = isBackward ? total - 1 - index : index;
      await page.evaluate(target => window.__tabbables[target].focus(), position);
      const description = await describeFocusedElement(page);
      if (description) visited.push(description);
   }
   return visited;
}

async function walkPage(page, browserName, isBackward) {
   if (browserName === "webkit") return walkProgrammatically(page, isBackward);
   return walkWithKey(page, isBackward ? "Shift+Tab" : "Tab");
}

function collectProblems(visited) {
   const problems = [];
   for (const description of visited) {
      if (description.isInsideIframeElement) continue;
      if (!description.hasBox) problems.push(`${description.label} has no box`);
      if (!description.hasIndicator) problems.push(`${description.label} has no visible focus indicator`);
      if (!description.isReachableAtSomePoint) problems.push(`${description.label} is fully hidden (top ${description.top}, bottom ${description.bottom})`);
   }
   return problems;
}

test.describe("requirement 12 - keyboard focus is visible and not hidden", () => {
   for (const viewport of viewports) {
      for (const sitePage of sitePages) {
         test(`${sitePage.file} at ${viewport.name} tabbing forward`, async ({ page, browserName }) => {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await page.goto(sitePage.route);
            await page.evaluate(() => document.fonts.ready);

            const visited = await walkPage(page, browserName, false);

            expect(visited.length, "number of focusable elements reached").toBeGreaterThanOrEqual(8);
            expect(collectProblems(visited)).toEqual([]);
         });

         test(`${sitePage.file} at ${viewport.name} tabbing backward`, async ({ page, browserName }) => {
            await page.setViewportSize({ width: viewport.width, height: viewport.height });
            await page.goto(sitePage.route);
            await page.evaluate(() => document.fonts.ready);

            const visited = await walkPage(page, browserName, true);

            expect(visited.length, "number of focusable elements reached").toBeGreaterThanOrEqual(8);
            expect(collectProblems(visited)).toEqual([]);
         });
      }
   }

   test("forward and backward tabbing reach the same elements on the services page", async ({ page, browserName }) => {
      test.setTimeout(150000);
      await page.goto("/services.html");
      const forward = await walkPage(page, browserName, false);
      await page.goto("/services.html");
      const backward = await walkPage(page, browserName, true);

      expect(new Set(backward.map(item => item.label))).toEqual(new Set(forward.map(item => item.label)));
   });
});

test.describe("requirement 12 - skip link", () => {
   for (const sitePage of sitePages) {
      test(`${sitePage.file} first Tab shows the skip link and activating it moves into main`, async ({ page, browserName }) => {
         await page.goto(sitePage.route);

         if (browserName === "webkit") await page.locator(selectors.skipLink).focus();
         else await page.keyboard.press("Tab");

         const skipLink = page.locator(selectors.skipLink);
         await expect(skipLink).toBeFocused();
         const isVisibleOnScreen = await skipLink.evaluate(link => {
            const rect = link.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            return rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= window.innerHeight && link.contains(hit);
         });
         expect(isVisibleOnScreen).toBe(true);
         const skipTarget = await skipLink.getAttribute("href");
         await page.keyboard.press("Enter");
         expect(new URL(page.url()).hash).toBe(skipTarget);
         if (browserName === "webkit") await page.locator("main a, main button, main summary, main input, main [tabindex='0']").first().focus();
         else await page.keyboard.press("Tab");
         const isInsideMain = await page.evaluate(() => Boolean(document.activeElement && document.activeElement.closest("main")));
         expect(isInsideMain).toBe(true);
      });
   }

   test("the skip link targets the main landmark", async ({ page }) => {
      await page.goto("/index.html");

      const target = await page.locator(selectors.skipLink).evaluate(link => document.querySelector(link.getAttribute("href"))?.tagName);

      expect(target).toBe("MAIN");
   });
});
