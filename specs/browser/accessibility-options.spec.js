import { test, expect } from "../../support/fixtures.js";
import { sitePages } from "../../support/constants.js";
import {
   allAccessibilityOptions,
   closeAccessibilityPanel,
   openAccessibilityPanel,
   openMenu,
   readRect,
   rectsOverlap,
   restoreFromBackForwardCache,
   selectors,
   setAccessibility,
   trackProblems
} from "../../support/page-helpers.js";

const readStoredSettings = page => page.evaluate(() => JSON.parse(localStorage.getItem("tzafnat-accessibility")));
const optionButton = (page, option) => page.locator(`#a11y-panel [data-option="${option}"]`);
const enlargeButton = page => page.locator('#a11y-panel [data-step="1"]');
const shrinkButton = page => page.locator('#a11y-panel [data-step="-1"]');

function parseColor(color) {
   const match = color.match(/rgba?\(([^)]+)\)/);
   if (!match) return null;
   const [red, green, blue, alpha = 1] = match[1].split(/[ ,\/]+/).filter(Boolean).map(Number);
   return { red, green, blue, alpha };
}

function luminance(color) {
   const channel = value => {
      const scaled = value / 255;
      return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
   };
   return 0.2126 * channel(color.red) + 0.7152 * channel(color.green) + 0.0722 * channel(color.blue);
}

function contrastRatio(foreground, background) {
   const first = luminance(parseColor(foreground));
   const second = luminance(parseColor(background));
   return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function firstFontFamily(fontFamily) {
   return fontFamily.split(",")[0].replace(/["']/g, "").trim().toLowerCase();
}

function longestDurationSeconds(durations) {
   return Math.max(0, ...durations.flatMap(value => value.split(",").map(part => parseFloat(part))).filter(Number.isFinite));
}

async function measure(page) {
   return page.evaluate(() => {
      const bodyStyle = getComputedStyle(document.body);
      const headingStyle = getComputedStyle(document.querySelector("h1"));
      const link = document.querySelector(".contact-bar a");
      const linkStyle = getComputedStyle(link);
      const durations = [...document.querySelectorAll("*")].flatMap(element => {
         const style = getComputedStyle(element);
         return [style.transitionDuration, style.animationDuration];
      });
      link.focus();
      const focusStyle = getComputedStyle(link);
      const focusState = { outlineWidth: parseFloat(focusStyle.outlineWidth) || 0, outlineStyle: focusStyle.outlineStyle, boxShadow: focusStyle.boxShadow };
      link.blur();
      return {
         bodyColor: bodyStyle.color,
         bodyBackground: bodyStyle.backgroundColor,
         bodyFontFamily: bodyStyle.fontFamily,
         headingFontFamily: headingStyle.fontFamily,
         bodyCursor: bodyStyle.cursor,
         bodyFontSize: parseFloat(bodyStyle.fontSize),
         htmlFontSize: parseFloat(getComputedStyle(document.documentElement).fontSize),
         htmlFilter: getComputedStyle(document.documentElement).filter,
         bodyFilter: bodyStyle.filter,
         linkTextDecoration: linkStyle.textDecorationLine,
         linkOutlineStyle: linkStyle.outlineStyle,
         linkOutlineWidth: parseFloat(linkStyle.outlineWidth) || 0,
         linkBorderWidth: parseFloat(linkStyle.borderTopWidth) || 0,
         motionDurations: durations,
         focusState,
         rootClasses: [...document.documentElement.classList, ...document.body.classList]
      };
   });
}

const optionEffects = {
   contrast: {
      isActive: (now, base) => {
         const hasChanged = now.bodyBackground !== base.bodyBackground || now.bodyColor !== base.bodyColor;
         const nowRatio = contrastRatio(now.bodyColor, now.bodyBackground);
         return hasChanged && nowRatio >= 12 && nowRatio >= contrastRatio(base.bodyColor, base.bodyBackground);
      }
   },
   gray: { isActive: now => now.htmlFilter.includes("grayscale") || now.bodyFilter.includes("grayscale") },
   links: {
      isActive: (now, base) => now.linkTextDecoration.includes("underline")
         && ((now.linkOutlineStyle !== "none" && now.linkOutlineWidth > 0) || now.linkBorderWidth > base.linkBorderWidth)
   },
   font: {
      isActive: (now, base) => firstFontFamily(now.bodyFontFamily) !== firstFontFamily(base.bodyFontFamily)
         && firstFontFamily(now.headingFontFamily) !== firstFontFamily(base.headingFontFamily)
   },
   motion: {
      isActive: now => longestDurationSeconds(now.motionDurations) === 0
   },
   focus: {
      isActive: (now, base) => now.focusState.outlineWidth > base.focusState.outlineWidth
         || (now.focusState.boxShadow !== "none" && base.focusState.boxShadow === "none")
   },
   cursor: { isActive: (now, base) => now.bodyCursor.includes("url(") && !base.bodyCursor.includes("url(") }
};

async function togglePanelOption(page, option) {
   await openAccessibilityPanel(page);
   await optionButton(page, option).click();
   await closeAccessibilityPanel(page);
}

function hasOptionClass(measurement, option) {
   return measurement.rootClasses.includes(`a11y-${option}`);
}

test.describe("requirement 8 - every option toggles its class and has a real effect", () => {
   for (const option of allAccessibilityOptions) {
      test(`${option} turns on, takes effect, and turns off again`, async ({ page }) => {
         await page.goto("/services.html");
         const base = await measure(page);
         if (option === "motion") expect(longestDurationSeconds(base.motionDurations), "page has motion to stop").toBeGreaterThan(0);

         await openAccessibilityPanel(page);
         await optionButton(page, option).click();
         await expect(optionButton(page, option)).toHaveAttribute("aria-pressed", "true");
         await closeAccessibilityPanel(page);
         const active = await measure(page);

         expect(hasOptionClass(active, option), "root class").toBe(true);
         expect(optionEffects[option].isActive(active, base), "computed style effect").toBe(true);

         await openAccessibilityPanel(page);
         await optionButton(page, option).click();
         await expect(optionButton(page, option)).toHaveAttribute("aria-pressed", "false");
         await closeAccessibilityPanel(page);
         const restored = await measure(page);

         expect(hasOptionClass(restored, option), "root class removed").toBe(false);
         expect(optionEffects[option].isActive(restored, base), "effect removed").toBe(false);
      });

      test(`${option} persists on another page and after a reload`, async ({ page }) => {
         await page.goto("/faq.html");
         const faqBase = await measure(page);
         await page.goto("/services.html");
         const servicesBase = await measure(page);

         await togglePanelOption(page, option);
         await page.goto("/faq.html");
         const onOtherPage = await measure(page);
         await page.reload();
         const afterReload = await measure(page);

         for (const [label, measurement] of [["other page", onOtherPage], ["after reload", afterReload]]) {
            expect(hasOptionClass(measurement, option), `${label} class`).toBe(true);
            if (option !== "motion") expect(optionEffects[option].isActive(measurement, faqBase), `${label} effect`).toBe(true);
         }
         if (option === "motion") {
            await page.goto("/services.html");
            expect(optionEffects.motion.isActive(await measure(page), servicesBase), "motion effect on services").toBe(true);
         }
         await openAccessibilityPanel(page);
         await expect(optionButton(page, option)).toHaveAttribute("aria-pressed", "true");
      });
   }

   test("options are independent: turning one on leaves the others off", async ({ page }) => {
      await page.goto("/index.html");

      await togglePanelOption(page, "gray");

      await openAccessibilityPanel(page);
      for (const option of allAccessibilityOptions.filter(name => name !== "gray")) {
         await expect(optionButton(page, option)).toHaveAttribute("aria-pressed", "false");
      }
   });
});

async function readResolvedColor(page, customPropertyName) {
   return page.evaluate(name => {
      const probe = document.createElement("span");
      probe.style.color = `var(${name})`;
      document.body.append(probe);
      const resolved = getComputedStyle(probe).color;
      probe.remove();
      return resolved;
   }, customPropertyName);
}

async function tabUntilFocused(page, selector) {
   for (let press = 0; press < 12; press += 1) {
      await page.keyboard.press("Tab");
      if (await page.evaluate(candidate => document.activeElement?.matches(candidate) ?? false, selector)) return;
   }
   throw new Error(`keyboard Tab never reached ${selector}`);
}

test.describe("requirement 8 - highlighted links keep a usable focus ring", () => {
   test("links option frames every link and button with a 2px solid accent outline offset by 2px", async ({ page }) => {
      await page.goto("/services.html");
      await togglePanelOption(page, "links");
      const accentColor = await readResolvedColor(page, "--accent");

      const frames = await page.evaluate(() => ["a.brand", ".contact-bar a", ".menu-toggle"].map(selector => {
         const style = getComputedStyle(document.querySelector(selector));
         return { selector, outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth, outlineColor: style.outlineColor, outlineOffset: style.outlineOffset };
      }));

      for (const frame of frames) {
         expect(frame, frame.selector).toEqual({
            selector: frame.selector,
            outlineStyle: "solid",
            outlineWidth: "2px",
            outlineColor: accentColor,
            outlineOffset: "2px"
         });
      }
   });

   test("links option still shows the normal focus ring, not the accent frame, on a link reached with the keyboard", async ({ page }) => {
      await page.goto("/services.html");
      await togglePanelOption(page, "links");
      await page.reload();
      const focusOuterColor = await readResolvedColor(page, "--focus-outer");
      const accentColor = await readResolvedColor(page, "--accent");

      if (page.context().browser().browserType().name() === "webkit") {
         await page.keyboard.press("Shift");
         await page.locator(".site-header a.brand").focus();
      } else {
         await tabUntilFocused(page, ".site-header a.brand");
      }

      const focused = await page.evaluate(() => {
         const style = getComputedStyle(document.activeElement);
         return {
            isFocusVisible: document.activeElement.matches(":focus-visible"),
            outlineStyle: style.outlineStyle,
            outlineWidth: style.outlineWidth,
            outlineColor: style.outlineColor
         };
      });
      expect(focused.isFocusVisible).toBe(true);
      expect(focusOuterColor).not.toBe(accentColor);
      expect(focused.outlineStyle).toBe("solid");
      expect(focused.outlineWidth).toBe("3px");
      expect(focused.outlineColor).toBe(focusOuterColor);
   });
});

test.describe("requirement 8 - text size", () => {
   async function readFontSize(page) {
      return (await measure(page)).bodyFontSize;
   }

   test("grows over four steps and stops at both ends", async ({ page }) => {
      await page.goto("/index.html");
      await openAccessibilityPanel(page);
      const sizes = [await readFontSize(page)];

      for (let step = 0; step < 3; step += 1) {
         await enlargeButton(page).click();
         sizes.push(await readFontSize(page));
      }
      await enlargeButton(page).click({ force: true });
      const afterExtraEnlarge = await readFontSize(page);
      for (let step = 0; step < 3; step += 1) await shrinkButton(page).click();
      const backToNormal = await readFontSize(page);
      await shrinkButton(page).click({ force: true });
      const afterExtraShrink = await readFontSize(page);

      expect(new Set(sizes).size).toBe(4);
      expect([...sizes].sort((first, second) => first - second)).toEqual(sizes);
      expect(afterExtraEnlarge).toBe(sizes[3]);
      expect(backToNormal).toBe(sizes[0]);
      expect(afterExtraShrink).toBe(sizes[0]);
   });

   test("the buttons have accessible names", async ({ page }) => {
      await page.goto("/index.html");
      await openAccessibilityPanel(page);

      await expect(page.getByRole("button", { name: /הקטנת טקסט|הקטן/ })).toBeVisible();
      await expect(page.getByRole("button", { name: /הגדלת טקסט|הגדל/ })).toBeVisible();
   });

   test("the chosen size persists on another page and after a reload", async ({ page }) => {
      await page.goto("/index.html");
      const normal = await readFontSize(page);
      await openAccessibilityPanel(page);
      await enlargeButton(page).click();
      await enlargeButton(page).click();
      const enlarged = await readFontSize(page);
      await closeAccessibilityPanel(page);

      await page.goto("/faq.html");
      const onOtherPage = await readFontSize(page);
      await page.reload();
      const afterReload = await readFontSize(page);

      expect(enlarged).toBeGreaterThan(normal);
      expect(onOtherPage).toBe(enlarged);
      expect(afterReload).toBe(enlarged);
   });

   test("enlarging the text enlarges the page text and not only the panel", async ({ page }) => {
      await page.goto("/faq.html");
      const headingBefore = await page.locator("main p, main summary").first().evaluate(element => parseFloat(getComputedStyle(element).fontSize));
      await openAccessibilityPanel(page);

      await enlargeButton(page).click();

      const headingAfter = await page.locator("main p, main summary").first().evaluate(element => parseFloat(getComputedStyle(element).fontSize));
      expect(headingAfter).toBeGreaterThan(headingBefore);
   });
});

test.describe("requirement 8 - reset", () => {
   test("clears every option and the text size, now and after a reload", async ({ page }) => {
      await page.goto("/index.html");
      const base = await measure(page);
      await openAccessibilityPanel(page);
      for (const option of allAccessibilityOptions) await optionButton(page, option).click();
      await enlargeButton(page).click();
      await enlargeButton(page).click();

      await page.locator(selectors.resetButton).click();

      for (const option of allAccessibilityOptions) {
         await expect(optionButton(page, option)).toHaveAttribute("aria-pressed", "false");
      }
      const afterReset = await measure(page);
      expect(afterReset.rootClasses.filter(name => name.startsWith("a11y-"))).toEqual([]);
      expect(afterReset.bodyFontSize).toBe(base.bodyFontSize);
      await page.reload();
      const afterReload = await measure(page);
      expect(afterReload.rootClasses.filter(name => name.startsWith("a11y-"))).toEqual([]);
      expect(afterReload.bodyFontSize).toBe(base.bodyFontSize);
      expect(afterReload.bodyBackground).toBe(base.bodyBackground);
   });

   test("also resets the tab position", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto("/index.html");
      const initial = await readRect(page.locator(selectors.accessibilityTab));
      const startX = initial.left + initial.width / 2;
      const startY = initial.top + initial.height / 2;
      await page.mouse.move(startX, startY);
      await page.mouse.down();
      await page.mouse.move(startX, startY + 100, { steps: 8 });
      await page.mouse.up();
      await openAccessibilityPanel(page);

      await page.locator(selectors.resetButton).click();
      await closeAccessibilityPanel(page);

      const afterReset = await readRect(page.locator(selectors.accessibilityTab));
      expect(Math.abs(afterReset.top - initial.top)).toBeLessThanOrEqual(3);
   });
});

test.describe("requirement 8 - corrupt saved settings", () => {
   const corruptValues = [
      ["text that is not json", "not json"],
      ["text size 99 with valid options", "{\"textSize\":99,\"options\":[\"contrast\",\"gray\"],\"tabTop\":100}"],
      ["wrong types everywhere", "{\"textSize\":\"huge\",\"options\":\"contrast\",\"tabTop\":\"top\"}"],
      ["a negative size and junk options", "{\"textSize\":-5,\"options\":[null,1,{},[]],\"tabTop\":null}"],
      ["a json null", "null"],
      ["an empty array", "[]"],
      ["a json string", "\"text\""],
      ["a number", "123"],
      ["options as an object", "{\"options\":{\"0\":\"contrast\"},\"textSize\":99999999999}"],
      ["absurd numbers", "{\"textSize\":1e300,\"tabTop\":-99999,\"options\":[]}"],
      ["an empty string", ""]
   ];

   async function discoverStorageKeys(page) {
      await page.goto("/index.html");
      await togglePanelOption(page, "links");
      const keys = await page.evaluate(() => Object.keys(localStorage));
      expect(keys.length, "the settings are saved in localStorage").toBeGreaterThan(0);
      return keys;
   }

   for (const [description, corruptValue] of corruptValues) {
      test(`every page still works when the saved settings are ${description}`, async ({ page }) => {
         await page.setViewportSize({ width: 1280, height: 720 });
         const keys = await discoverStorageKeys(page);
         await page.goto("/index.html");
         await openAccessibilityPanel(page);
         const normalSize = (await measure(page)).bodyFontSize;
         for (let step = 0; step < 4; step += 1) if (await enlargeButton(page).isEnabled()) await enlargeButton(page).click();
         const largestSize = (await measure(page)).bodyFontSize;
         await page.locator(selectors.resetButton).click();
         await page.evaluate(({ storageKeys, value }) => storageKeys.forEach(key => localStorage.setItem(key, value)), { storageKeys: keys, value: corruptValue });
         const problems = trackProblems(page);

         for (const sitePage of sitePages) {
            await page.goto(sitePage.route);
            const measurement = await measure(page);
            expect(measurement.bodyFontSize, `${sitePage.file} font size`).toBeGreaterThanOrEqual(normalSize - 0.5);
            expect(measurement.bodyFontSize, `${sitePage.file} font size`).toBeLessThanOrEqual(largestSize + 0.5);
            const tabRect = await readRect(page.locator(selectors.accessibilityTab));
            const toggleRect = await readRect(page.locator(selectors.menuToggle));
            const barRect = await readRect(page.locator(selectors.contactBar));
            expect(tabRect.top, `${sitePage.file} tab top`).toBeGreaterThanOrEqual(0);
            expect(tabRect.bottom, `${sitePage.file} tab bottom`).toBeLessThanOrEqual(720);
            expect(rectsOverlap(tabRect, toggleRect) || rectsOverlap(tabRect, barRect), `${sitePage.file} tab overlap`).toBe(false);
            await openMenu(page);
            await page.keyboard.press("Escape");
            await openAccessibilityPanel(page);
            await closeAccessibilityPanel(page);
         }
         expect(problems.pageErrors).toEqual([]);
         expect(problems.consoleErrors).toEqual([]);
      });
   }
});

test.describe("requirement 8 - a page restored from the back-forward cache", () => {
   async function restoreAfterSettingsChangedElsewhere(page) {
      await page.goto("/index.html");
      await page.evaluate(() => localStorage.setItem("tzafnat-accessibility", JSON.stringify({ textSize: 2, options: ["contrast"] })));
      await restoreFromBackForwardCache(page);
   }

   test("shows the settings that are stored now", async ({ page }) => {
      await restoreAfterSettingsChangedElsewhere(page);

      await expect(page.locator("html")).toHaveClass(/a11y-contrast/);
      await expect(page.locator("html")).toHaveClass(/a11y-large/);
      expect(await page.evaluate(() => document.documentElement.style.fontSize)).toBe("130%");
      await openAccessibilityPanel(page);
      await expect(optionButton(page, "contrast")).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("#text-size-label")).toHaveText("גדול מאוד");
   });

   test("keeps the stored settings when another option is chosen", async ({ page }) => {
      await restoreAfterSettingsChangedElsewhere(page);
      await openAccessibilityPanel(page);

      await optionButton(page, "links").click();

      const stored = await readStoredSettings(page);
      expect(stored.textSize).toBe(2);
      expect([...stored.options].sort()).toEqual(["contrast", "links"]);
   });

   test("keeps the chosen settings when the browser storage can be read but not written", async ({ page }) => {
      await page.addInitScript(() => {
         const rejectWrite = () => {
            throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
         };
         const storedValue = JSON.stringify({ textSize: 0, options: ["gray"] });
         Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: name => name === "tzafnat-accessibility" ? storedValue : null, setItem: rejectWrite } });
      });
      await page.goto("/index.html");
      await setAccessibility(page, { textSteps: 1, options: ["contrast"] });

      await restoreFromBackForwardCache(page);

      await expect(page.locator("html")).toHaveClass(/a11y-contrast/);
      await expect(page.locator("html")).toHaveClass(/a11y-gray/);
      await expect(page.locator("html")).toHaveClass(/a11y-large/);
      await openAccessibilityPanel(page);
      await expect(optionButton(page, "contrast")).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("#text-size-label")).toHaveText("גדול");
   });

   test("keeps the chosen high contrast when the browser storage is blocked", async ({ page }) => {
      await page.addInitScript(() => {
         const blockAccess = () => {
            throw new DOMException("The operation is insecure.", "SecurityError");
         };
         Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: blockAccess, setItem: blockAccess } });
      });
      await page.goto("/index.html");
      await setAccessibility(page, { options: ["contrast"] });
      await expect(page.locator("html")).toHaveClass(/a11y-contrast/);

      await restoreFromBackForwardCache(page);

      await expect(page.locator("html")).toHaveClass(/a11y-contrast/);
      await openAccessibilityPanel(page);
      await expect(optionButton(page, "contrast")).toHaveAttribute("aria-pressed", "true");
   });
});

test.describe("requirement 8 - the menu button lines when motion is stopped", () => {
   const findAnimatedLines = page => page.locator(".menu-toggle-lines").evaluate(element => ["::before", "::after"].filter(pseudoElement => {
      const style = getComputedStyle(element, pseudoElement);
      return style.transitionProperty !== "none" && style.transitionDuration.split(",").some(duration => parseFloat(duration) > 0);
   }));

   test("have no transition with the stop-animations option", async ({ page }) => {
      await page.goto("/index.html");

      await setAccessibility(page, { options: ["motion"] });

      expect(await findAnimatedLines(page)).toEqual([]);
   });

   test("have no transition when the system prefers reduced motion", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });

      await page.goto("/index.html");

      expect(await findAnimatedLines(page)).toEqual([]);
   });
});
