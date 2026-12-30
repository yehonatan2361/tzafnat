import { test, expect } from "../../support/fixtures.js";
import { googleAnalyticsMeasurementId, sitePages, testGoogleAnalyticsId } from "../../support/constants.js";
import { entriesToCommands, entriesToConsentCalls, entriesToObjects, installDataLayerRecorder, readDataLayerEntries } from "../../support/data-layer.js";
import { blockExternalProtocolNavigation, normalizeText, restoreFromBackForwardCache, selectors } from "../../support/page-helpers.js";
import { openLoadedPrivacyDialog, privacyCloseButton, privacyDialog, privacyTriggers } from "../../support/privacy-dialog-helpers.js";
import { configureSite } from "../../support/site-config.js";
import { approvedCookieBannerText, cookieBannerPrivacyLinkText } from "../../support/spec-data.js";
import {
   acceptCookies,
   clearDataLayerLog,
   cookieBanner,
   prepareMeasuredSite,
   readEvents,
   refuseCookies,
   settleEvents
} from "../../support/measurement-helpers.js";

const googleMapsHost = "www.google.com";

test.describe("requirement 10 - no measurement id configured", () => {
   for (const sitePage of sitePages) {
      test(`${sitePage.file} shows no banner, loads no third-party script and has no dataLayer content`, async ({ page, network }) => {
         await page.goto(sitePage.route);
         await page.waitForLoadState("networkidle");
         await settleEvents(page);

         await expect(cookieBanner(page)).toBeHidden();
         const externalScripts = await page.evaluate(() => [...document.querySelectorAll("script[src]")].map(script => script.src).filter(source => !source.startsWith(location.origin)));
         const dataLayer = await page.evaluate(() => (window.dataLayer === undefined ? null : window.dataLayer.length));
         const thirdPartyHosts = network.thirdPartyRequests().map(request => new URL(request.url).hostname).filter(host => host !== googleMapsHost);
         expect(externalScripts).toEqual([]);
         expect(dataLayer === null || dataLayer === 0, `dataLayer length ${dataLayer}`).toBe(true);
         expect(thirdPartyHosts).toEqual([]);
         expect(network.tagManagerRequests()).toEqual([]);
      });
   }

   test("interacting with the page still produces no dataLayer entries", async ({ page }) => {
      await page.goto("/faq.html");

      await page.locator(selectors.menuToggle).click();
      await page.locator(".faq summary").nth(1).click();
      await page.mouse.wheel(0, 800);
      await settleEvents(page);

      const dataLayer = await page.evaluate(() => (window.dataLayer === undefined ? 0 : window.dataLayer.length));
      expect(dataLayer).toBe(0);
   });

   test("a stored acceptance loads nothing and shows no banner once the id is empty again", async ({ page, network }) => {
      await prepareMeasuredSite(page);
      await page.goto("/index.html");
      await acceptCookies(page, network);
      await configureSite(page.context(), { googleAnalyticsId: "" });
      network.reset();
      await clearDataLayerLog(page);

      await page.reload();
      await page.waitForLoadState("networkidle");
      await settleEvents(page);

      await expect(cookieBanner(page)).toBeHidden();
      expect(network.googleMeasurementRequests()).toEqual([]);
      expect(await readDataLayerEntries(page)).toEqual([]);
   });

   test("the cookie settings button stays hidden on the privacy page", async ({ page }) => {
      await page.goto("/privacy.html");
      await settleEvents(page);

      await expect(page.locator("[data-measurement-toggle]")).toBeHidden();
   });
});

test.describe("requirement 10 - measurement id configured, before a choice", () => {
   test.beforeEach(async ({ page }) => {
      await prepareMeasuredSite(page);
   });

   for (const sitePage of sitePages) {
      test(`${sitePage.file} shows the cookie banner with one button and no refusal`, async ({ page }) => {
         await page.goto(sitePage.route);

         await expect(cookieBanner(page)).toBeVisible();
         await expect(page.locator(`${selectors.cookieBanner} ${selectors.cookieAccept}`)).toBeVisible();
         await expect(cookieBanner(page).getByRole("button")).toHaveText(["הבנתי"]);
      });
   }

   test("the banner buttons have accessible names", async ({ page }) => {
      await page.goto("/index.html");

      const names = await cookieBanner(page).getByRole("button").evaluateAll(buttons => buttons.map(button => (button.getAttribute("aria-label") || button.innerText).trim()));

      expect(names.length).toBe(1);
      expect(names.every(name => name.length > 0)).toBe(true);
   });

   test("the banner says that continued use is consent to cookies", async ({ page }) => {
      await page.goto("/index.html");

      await expect(cookieBanner(page).locator("p")).toHaveText(approvedCookieBannerText);
   });

   test("the banner keeps its privacy policy link", async ({ page }) => {
      await page.goto("/index.html");

      const link = cookieBanner(page).getByRole("link", { name: cookieBannerPrivacyLinkText });

      await expect(link).toHaveCount(1);
      await expect(link).toHaveAttribute("href", /privacy\.html$/);
   });

   test("loads nothing before the visitor does anything", async ({ page, network }) => {
      await page.goto("/index.html");
      await page.waitForLoadState("networkidle");
      await settleEvents(page);

      expect(network.thirdPartyRequests()).toEqual([]);
      expect(await readDataLayerEntries(page)).toEqual([]);
   });

   for (const [name, act] of [
      ["scrolling", page => page.mouse.wheel(0, 600)],
      ["a click", page => page.locator(selectors.menuToggle).click()],
      ["a scroll key", page => page.keyboard.press("PageDown")]
   ]) {
      test(`${name} counts as continued use: measuring starts, the banner stays, and is gone on the next page`, async ({ page, network }) => {
         await page.goto("/index.html");
         await expect(cookieBanner(page)).toBeVisible();
         await page.mouse.move(400, 300);

         await act(page);

         await expect.poll(() => network.tagManagerScriptRequests().length).toBe(1);
         await expect(cookieBanner(page)).toBeVisible();
         await page.goto("/faq.html");
         await settleEvents(page);
         await expect(cookieBanner(page)).toBeHidden();
      });
   }

   test("keyboard focus movement alone is not consent", async ({ page, network }) => {
      await page.goto("/index.html");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await settleEvents(page);

      expect(network.tagManagerRequests()).toEqual([]);
   });

   const readStoredChoice = page => page.evaluate(() => localStorage.getItem("tzafnat-cookie-consent"));

   for (const fieldSelector of ["#full-name", "#message"]) {
      test(`typing spaces and moving the caret in ${fieldSelector} with the keyboard is not consent`, async ({ page, network }) => {
         await page.goto("/contact.html");
         await expect(cookieBanner(page)).toBeVisible();
         await page.locator(fieldSelector).focus();

         await page.keyboard.type("דנה לוי");
         for (const key of ["Space", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]) await page.keyboard.press(key);
         await settleEvents(page);

         await expect(page.locator(fieldSelector)).toHaveValue("דנה לוי ");
         expect(await readStoredChoice(page)).toBeNull();
         expect(network.tagManagerRequests()).toEqual([]);
      });
   }

   test("a scroll key outside a field is still consent after typing in one", async ({ page, network }) => {
      await page.goto("/contact.html");
      await page.locator("#full-name").focus();
      await page.keyboard.type("דנה לוי");
      await page.locator("#full-name").blur();

      await page.keyboard.press("PageDown");

      await expect.poll(() => readStoredChoice(page)).toBe("granted");
      await expect.poll(() => network.tagManagerScriptRequests().length).toBe(1);
   });

   test("reading the policy from the banner is not consent and measuring can be refused there", async ({ page, network }) => {
      await page.goto("/index.html");
      await openLoadedPrivacyDialog(page, privacyTriggers.cookieBanner);
      await privacyDialog(page).locator("li").first().hover();
      await page.mouse.wheel(0, 300);
      await settleEvents(page);
      expect(network.tagManagerRequests()).toEqual([]);

      await privacyDialog(page).locator(selectors.measurementToggle).click();
      await page.keyboard.press("Escape");
      await page.locator(selectors.menuToggle).click();
      await settleEvents(page);

      expect(network.tagManagerRequests()).toEqual([]);
      await expect(cookieBanner(page)).toBeHidden();
   });

   test("reading the privacy page is not consent", async ({ page, network }) => {
      await page.goto("/privacy.html");
      await page.mouse.move(400, 300);
      await page.mouse.wheel(0, 600);
      await settleEvents(page);

      expect(network.tagManagerRequests()).toEqual([]);
      await expect(cookieBanner(page)).toBeVisible();
   });

   test("sets consent default to denied before any choice", async ({ page }) => {
      await page.goto("/index.html");
      await settleEvents(page);

      const defaults = entriesToConsentCalls(await readDataLayerEntries(page)).filter(call => call.action === "default");

      for (const call of defaults) expect(call.state.analytics_storage).toBe("denied");
      expect(defaults.length === 0 || defaults.every(call => call.state.ad_storage === "denied")).toBe(true);
   });
});

test.describe("requirement 10 - refusing", () => {
   test.beforeEach(async ({ page }) => {
      await prepareMeasuredSite(page);
   });

   test("after refusal nothing loads, no events are recorded and the banner stays away", async ({ page, network }) => {
      await page.goto("/index.html");
      await refuseCookies(page);

      await page.locator(selectors.menuToggle).click();
      await page.mouse.wheel(0, 1500);
      await settleEvents(page);

      expect(network.googleMeasurementRequests()).toEqual([]);
      expect(network.tagManagerRequests()).toEqual([]);
      expect(await readEvents(page)).toEqual([]);
      await expect(cookieBanner(page)).toBeHidden();
   });

   test("after refusal the dataLayer holds no js, config or event command and nothing granted", async ({ page }) => {
      await page.goto("/index.html");
      await refuseCookies(page);

      await page.locator(selectors.menuToggle).click();
      await page.mouse.wheel(0, 1500);
      await settleEvents(page);

      const commands = entriesToCommands(await readDataLayerEntries(page));
      expect(commands.filter(entry => ["js", "config", "event"].includes(entry.command))).toEqual([]);
      expect(JSON.stringify(commands)).not.toContain("granted");
   });

   test("the refusal is remembered on other pages and after a reload", async ({ page, network }) => {
      await page.goto("/index.html");
      await refuseCookies(page);

      for (const route of ["/services.html", "/faq.html", "/contact.html"]) {
         await page.goto(route);
         await settleEvents(page);
         await expect(cookieBanner(page), route).toBeHidden();
      }
      await page.reload();
      await settleEvents(page);

      expect(network.tagManagerRequests()).toEqual([]);
      expect(await readEvents(page)).toEqual([]);
      await expect(cookieBanner(page)).toBeHidden();
   });

   test("consent is never updated to granted after a refusal", async ({ page }) => {
      await page.goto("/index.html");
      await refuseCookies(page);
      await page.goto("/services.html");
      await settleEvents(page);

      const grantedUpdates = entriesToConsentCalls(await readDataLayerEntries(page)).filter(call => call.action === "update" && Object.values(call.state).includes("granted"));

      expect(grantedUpdates).toEqual([]);
   });
});

test.describe("requirement 10 - accepting", () => {
   test.beforeEach(async ({ page }) => {
      await prepareMeasuredSite(page);
   });

   const consentDenied = { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" };
   const consentGranted = { analytics_storage: "granted", ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" };

   test("pushes consent default denied, consent update granted, js, config and page_view in this order", async ({ page, network }) => {
      await page.goto("/index.html");

      await acceptCookies(page, network);

      const commands = entriesToCommands(await readDataLayerEntries(page)).slice(0, 5);
      expect(commands.map(entry => entry.command)).toEqual(["consent", "consent", "js", "config", "event"]);
      expect(commands[0].args).toEqual(["default", consentDenied]);
      expect(commands[1].args).toEqual(["update", consentGranted]);
      expect(commands[2].argumentTypes).toEqual(["Date"]);
      expect(commands[3].args).toEqual([testGoogleAnalyticsId, { send_page_view: false }]);
      expect(commands[4].args[0]).toBe("page_view");
   });

   test("the js command carries the current date", async ({ page, network }) => {
      const before = Date.now();
      await page.goto("/index.html");

      await acceptCookies(page, network);

      const jsCommand = entriesToCommands(await readDataLayerEntries(page)).find(entry => entry.command === "js");
      const dateValue = new Date(jsCommand.args[0]).getTime();
      expect(dateValue).toBeGreaterThanOrEqual(before - 1000);
      expect(dateValue).toBeLessThanOrEqual(Date.now() + 1000);
   });

   test("pushes every command as an arguments object, which is what gtag.js reads", async ({ page, network }) => {
      await page.goto("/index.html");

      await acceptCookies(page, network);

      const entries = await readDataLayerEntries(page);
      expect(entriesToObjects(entries)).toEqual([]);
      expect(entries.length).toBeGreaterThanOrEqual(5);
      expect(entries.every(entry => entry.isArgumentsObject === true)).toBe(true);
   });

   test("loads gtag/js from googletagmanager.com once with the configured id", async ({ page, network }) => {
      await page.goto("/index.html");

      await acceptCookies(page, network);
      await settleEvents(page);

      const scriptRequests = network.tagManagerScriptRequests();
      expect(scriptRequests).toHaveLength(1);
      const scriptUrl = new URL(scriptRequests[0].url);
      expect(scriptUrl.origin).toBe("https://www.googletagmanager.com");
      expect(scriptUrl.pathname).toBe("/gtag/js");
      expect(scriptUrl.searchParams.get("id")).toBe(testGoogleAnalyticsId);
      expect(network.tagManagerRequests()).toHaveLength(1);
      expect(await page.evaluate(() => window.__gtagStubLoadCount)).toBe(1);
   });

   test("never requests gtm.js and pushes no Tag Manager start object", async ({ page, network }) => {
      await page.goto("/index.html");

      await acceptCookies(page, network);
      await settleEvents(page);

      const requestedPaths = network.requests.map(request => new URL(request.url).pathname);
      expect(requestedPaths).not.toContain("/gtm.js");
      expect(JSON.stringify(await readDataLayerEntries(page))).not.toContain("gtm.");
   });

   test("sets the consent default before the gtag script runs", async ({ page, network }) => {
      await page.goto("/index.html");

      await acceptCookies(page, network);

      const defaultCall = entriesToConsentCalls(await readDataLayerEntries(page)).find(call => call.action === "default");
      const loadedAtLogLength = Number(await page.evaluate(() => sessionStorage.getItem("__gtagLoadedAtLogLength")));
      expect(defaultCall, "consent default call").toBeTruthy();
      expect(defaultCall.index).toBeLessThan(loadedAtLogLength);
   });

   test("records exactly one page view after accepting, with a page name and a traffic source", async ({ page, network }) => {
      await page.goto("/index.html");

      await acceptCookies(page, network);
      await settleEvents(page);

      const pageViews = (await readEvents(page)).filter(event => event.name === "page_view");
      expect(pageViews).toHaveLength(1);
      expect(pageViews[0].params.page_name).toBeTruthy();
      expect(pageViews[0].params.traffic_source).toBeTruthy();
   });

   test("grants nothing and loads nothing until the accept button is pressed", async ({ page, network }) => {
      await page.goto("/index.html");
      await settleEvents(page);

      expect(JSON.stringify(await readDataLayerEntries(page))).not.toContain("granted");
      expect(network.googleMeasurementRequests()).toEqual([]);

      await acceptCookies(page, network);

      expect(JSON.stringify(await readDataLayerEntries(page))).toContain("granted");
   });

   test("the choice persists to other pages with no banner and one page view each", async ({ page, network }) => {
      await page.goto("/index.html");
      await acceptCookies(page, network);
      network.reset();
      await clearDataLayerLog(page);

      await page.goto("/contact.html");

      await expect.poll(() => network.tagManagerScriptRequests().length).toBe(1);
      await expect.poll(async () => (await readEvents(page)).filter(event => event.name === "page_view").length).toBe(1);
      await expect(cookieBanner(page)).toBeHidden();
      await settleEvents(page);
      expect((await readEvents(page)).filter(event => event.name === "page_view")).toHaveLength(1);
   });

   test("the choice persists after a reload without the banner", async ({ page, network }) => {
      await page.goto("/index.html");
      await acceptCookies(page, network);
      network.reset();

      await page.reload();

      await expect.poll(() => network.tagManagerScriptRequests().length).toBe(1);
      await expect(cookieBanner(page)).toBeHidden();
   });

   test("every later page load requests gtag/js once, shows no banner and records one page view", async ({ page, network }) => {
      await page.goto("/index.html");
      await acceptCookies(page, network);

      for (const route of ["/services.html", "/faq.html", "/contact.html", "/privacy.html", "/index.html"]) {
         network.reset();
         await clearDataLayerLog(page);

         await page.goto(route);

         await expect.poll(() => network.tagManagerScriptRequests().length, route).toBe(1);
         await expect.poll(async () => (await readEvents(page)).filter(event => event.name === "page_view").length, route).toBe(1);
         await settleEvents(page);
         expect(network.tagManagerScriptRequests(), route).toHaveLength(1);
         expect((await readEvents(page)).filter(event => event.name === "page_view"), route).toHaveLength(1);
         await expect(cookieBanner(page), route).toBeHidden();
      }
   });
});

test.describe("requirement 10 - stopping and resuming the measurement", () => {
   const isDisabled = page => page.evaluate(id => window[`ga-disable-${id}`], testGoogleAnalyticsId);

   test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await prepareMeasuredSite(page);
      await page.goto("/index.html");
   });

   test("stopping on the privacy page ends measuring at once and on the next page", async ({ page, network }) => {
      await acceptCookies(page, network);
      await page.goto("/privacy.html");
      const toggle = page.locator(selectors.measurementToggle);
      await expect(toggle).toHaveText("הפסקת המדידה");
      await toggle.scrollIntoViewIfNeeded();
      await settleEvents(page);
      const eventsBefore = await readEvents(page);

      await toggle.click();
      await expect(toggle).toHaveText("הפעלת המדידה מחדש");
      await page.locator('.contact-bar a[href^="tel:"]').click();
      expect(await isDisabled(page)).toBe(true);
      expect(await readEvents(page)).toEqual(eventsBefore);

      network.reset();
      await page.goto("/services.html");
      await page.locator(selectors.menuToggle).click();
      await settleEvents(page);
      expect(network.tagManagerRequests()).toEqual([]);
      await expect(cookieBanner(page)).toBeHidden();
   });

   test("stopping before any consent closes the banner and loads nothing", async ({ page, network }) => {
      await page.goto("/privacy.html");
      await page.locator(selectors.measurementToggle).click();
      await settleEvents(page);

      await expect(cookieBanner(page)).toBeHidden();
      expect(network.tagManagerRequests()).toEqual([]);
   });

   test("resuming after a refusal loads gtag/js once with one page view", async ({ page, network }) => {
      await refuseCookies(page);
      await page.goto("/privacy.html");
      await page.locator(selectors.measurementToggle).click();

      await expect.poll(() => network.tagManagerScriptRequests().length).toBe(1);
      expect(await isDisabled(page)).toBe(false);
      expect((await readEvents(page)).filter(event => event.name === "page_view")).toHaveLength(1);
   });

   test("stopping and resuming on one page does not configure or count the page twice", async ({ page, network }) => {
      await page.goto("/privacy.html");
      const toggle = page.locator(selectors.measurementToggle);
      await acceptCookies(page, network);
      await toggle.click();
      await toggle.click();
      await settleEvents(page);

      expect(network.tagManagerScriptRequests()).toHaveLength(1);
      expect((await readEvents(page)).filter(event => event.name === "page_view")).toHaveLength(1);
      expect(await isDisabled(page)).toBe(false);
   });

   test("stopping from the window keeps a half-typed form", async ({ page, network }) => {
      await page.goto("/contact.html");
      await acceptCookies(page, network);
      await page.locator('#contact-form [name="name"]').fill("ישראל");
      await openLoadedPrivacyDialog(page, privacyTriggers.pageEnd);
      await privacyDialog(page).locator(selectors.measurementToggle).click();
      await page.keyboard.press("Escape");

      await expect(page.locator('#contact-form [name="name"]')).toHaveValue("ישראל");
      expect(await isDisabled(page)).toBe(true);
   });

   for (const [choiceElsewhere, labelBefore, labelAfter, choiceAfterPress] of [
      ["denied", "הפסקת המדידה", "הפעלת המדידה מחדש", "granted"],
      ["granted", "הפעלת המדידה מחדש", "הפסקת המדידה", "denied"]
   ]) {
      test(`a restored page labels the measuring button after the choice became ${choiceElsewhere} elsewhere, and pressing it does what it says`, async ({ page, network }) => {
         if (choiceElsewhere === "denied") await acceptCookies(page, network);
         else await refuseCookies(page);
         await page.goto("/privacy.html");
         const toggle = page.locator(selectors.measurementToggle);
         await expect(toggle).toHaveText(labelBefore);
         await page.evaluate(choice => localStorage.setItem("tzafnat-cookie-consent", choice), choiceElsewhere);

         await restoreFromBackForwardCache(page);

         await expect(toggle).toHaveText(labelAfter);
         await toggle.click();
         expect(await page.evaluate(() => localStorage.getItem("tzafnat-cookie-consent"))).toBe(choiceAfterPress);
         expect(await isDisabled(page)).toBe(choiceAfterPress === "denied");
         await expect(toggle).toHaveText(labelBefore);
      });
   }

   for (const [closeName, close] of [
      ["the close button", page => privacyCloseButton(page).click()],
      ["Escape", page => page.keyboard.press("Escape")]
   ]) {
      test(`stopping in the window opened from the notice and closing it with ${closeName} focuses the footer privacy link`, async ({ page }) => {
         await openLoadedPrivacyDialog(page, privacyTriggers.cookieBanner);
         await privacyDialog(page).locator(selectors.measurementToggle).click();
         await expect(cookieBanner(page)).toBeHidden();

         await close(page);

         await expect(privacyDialog(page)).toBeHidden();
         await expect(page.locator(".site-footer .privacy-link")).toBeFocused();
      });
   }

   test("a page restored from the back-forward cache follows a stop made elsewhere", async ({ page, network }) => {
      await acceptCookies(page, network);
      await page.evaluate(() => {
         localStorage.setItem("tzafnat-cookie-consent", "denied");
         dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
      });

      expect(await isDisabled(page)).toBe(true);
   });
});

test.describe("requirement 10 - the shipped site configuration", () => {
   test.use({ useShippedSiteConfig: true });

   test.beforeEach(async ({ page }) => {
      await installDataLayerRecorder(page.context());
      await blockExternalProtocolNavigation(page.context());
   });

   test("holds the Google Analytics measurement id and no Tag Manager id", async ({ page }) => {
      await page.goto("/index.html");

      const configuredKeys = await page.evaluate(() => Object.keys(siteConfig));
      expect(await page.evaluate(() => siteConfig.googleAnalyticsId)).toBe(googleAnalyticsMeasurementId);
      expect(configuredKeys).not.toContain("googleTagManagerId");
   });

   for (const sitePage of sitePages) {
      test(`${sitePage.file} shows the banner with the approved text and the privacy link`, async ({ page }) => {
         await page.goto(sitePage.route);

         await expect(cookieBanner(page)).toBeVisible();
         expect(normalizeText(await cookieBanner(page).locator("p").innerText())).toBe(approvedCookieBannerText);
         await expect(cookieBanner(page).getByRole("link", { name: cookieBannerPrivacyLinkText })).toBeVisible();
      });
   }

   test("sends no Google request and records nothing before the visitor does anything", async ({ page, network }) => {
      await page.goto("/index.html");
      await page.waitForLoadState("networkidle");
      await settleEvents(page);

      await expect(cookieBanner(page)).toBeVisible();
      expect(network.googleMeasurementRequests()).toEqual([]);
      expect(network.blockedExternalUrls).toEqual([]);
      expect(await readDataLayerEntries(page)).toEqual([]);
   });

   test("accepting requests gtag/js with the shipped measurement id once and configures that id", async ({ page, network }) => {
      await page.goto("/index.html");

      await acceptCookies(page, network);
      await settleEvents(page);

      const scriptRequests = network.tagManagerScriptRequests();
      expect(scriptRequests).toHaveLength(1);
      expect(scriptRequests[0].url).toBe(`https://www.googletagmanager.com/gtag/js?id=${googleAnalyticsMeasurementId}`);
      const configCall = entriesToCommands(await readDataLayerEntries(page)).find(entry => entry.command === "config");
      expect(configCall.args).toEqual([googleAnalyticsMeasurementId, { send_page_view: false }]);
      expect(network.requests.map(request => new URL(request.url).pathname)).not.toContain("/gtm.js");
   });

   test("refusing sends no Google request and records no event", async ({ page, network }) => {
      await page.goto("/index.html");

      await refuseCookies(page);
      await page.mouse.wheel(0, 1500);
      await settleEvents(page);

      expect(network.googleMeasurementRequests()).toEqual([]);
      expect(await readEvents(page)).toEqual([]);
   });
});
