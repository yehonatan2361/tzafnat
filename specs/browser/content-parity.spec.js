import { pathToFileURL } from "node:url";
import { test, expect } from "../../support/fixtures.js";
import { contentPages, mockupFile } from "../../support/constants.js";
import { describeFirstDifference, normalizeQuotes, normalizeText, tokenize } from "../../support/page-helpers.js";
import { applyApprovedContactOrder, applyApprovedHomeTestimonial, applyRemovedOpenFilesButton, approvedThirdTestimonial, buildApprovedPrivacyMainText } from "../../support/spec-data.js";

const mockupUrl = pathToFileURL(mockupFile).href;
const cookiesHeading = "עוגיות וכלי מדידה";
const mockupEnquiryPlaceholder = "[להשלמה: שירות קבלת הפניות ומשך השמירה]";
const approvedEnquirySentence = "הפניות נשלחות דרך שירות הטפסים Web3Forms לתיבת המייל של המשרד, ונשמרות בה ללא הגבלת זמן.";

function buildExpectedMainText(pageKey, mockupText) {
   if (pageKey === "contact") return applyApprovedContactOrder(normalizeText(mockupText));
   if (pageKey === "home") return applyApprovedHomeTestimonial(normalizeText(mockupText));
   return applyRemovedOpenFilesButton(normalizeText(mockupText));
}

const joinRequiredMarks = text => text.replace(/\s+\*/g, "*");

async function closeEveryQuestion(page) {
   await page.locator('[data-page="faq"] details').evaluateAll(questions => questions.forEach(question => { question.open = false; }));
}

async function readMockupVisibleText(page, key) {
   await page.goto(`${mockupUrl}#${key}`);
   if (key === "faq") await closeEveryQuestion(page);
   return page.locator(`[data-page="${key}"]`).innerText();
}

async function readMockupWordLevel(page, selector) {
   await page.goto(mockupUrl);
   return page.locator(selector).evaluateAll(elements => elements.map(element => element.textContent));
}

async function removeReadMoreButtons(page) {
   await page.locator(".testimonial-toggle").evaluateAll(buttons => buttons.forEach(button => button.remove()));
}

async function readSiteWordLevel(page, route, selector) {
   await page.goto(route);
   await removeReadMoreButtons(page);
   return page.locator(selector).evaluateAll(elements => elements.map(element => element.textContent));
}

function expectSameWords(actualTexts, expectedTexts) {
   expect(actualTexts).toHaveLength(expectedTexts.length);
   actualTexts.forEach((actualText, index) => {
      expect(describeFirstDifference(normalizeQuotes(actualText), normalizeQuotes(expectedTexts[index])), `item ${index + 1}`).toBeNull();
   });
}

test.describe("requirement 2 - visible text of main matches the mockup", () => {
   for (const sitePage of contentPages.filter(candidate => candidate.key !== "privacy")) {
      test(`${sitePage.file} main text equals the mockup ${sitePage.key} page`, async ({ page }) => {
         const mockupText = await readMockupVisibleText(page, sitePage.dataPage);
         const expectedText = buildExpectedMainText(sitePage.key, mockupText);
         await page.setViewportSize({ width: 1280, height: 720 });
         await page.goto(sitePage.route);
         await removeReadMoreButtons(page);

         const siteText = await page.locator("main").innerText();

         expect(describeFirstDifference(normalizeQuotes(joinRequiredMarks(siteText)), normalizeQuotes(joinRequiredMarks(expectedText)))).toBeNull();
      });
   }

   test("privacy.html main text equals the approved policy of the launch completion mockup with a three year copy", async ({ page }) => {
      await page.goto("/privacy.html");

      const siteText = normalizeText(await page.locator("main").innerText());

      expect(describeFirstDifference(normalizeQuotes(siteText), normalizeQuotes(buildApprovedPrivacyMainText()))).toBeNull();
   });

   test("privacy.html cookies section has real content and a settings control", async ({ page }) => {
      await page.goto("/privacy.html");

      const siteText = normalizeText(await page.locator("main").innerText());
      const cookiesSection = siteText.slice(siteText.indexOf(cookiesHeading) + cookiesHeading.length);

      expect(tokenize(cookiesSection.replace(/\[להשלמה[^\]]*\]/g, "")).length).toBeGreaterThan(8);
      await expect(page.locator("[data-measurement-toggle]")).toHaveCount(1);
   });

   test("privacy.html cookies section no longer contains the mockup placeholder", async ({ page }) => {
      await page.goto("/privacy.html");

      const siteText = normalizeText(await page.locator("main").innerText());
      const cookiesSection = siteText.slice(siteText.indexOf(cookiesHeading) + cookiesHeading.length);

      expect(cookiesSection).not.toContain("[להשלמה");
   });

   test("privacy.html states the approved enquiry storage sentence and has no enquiry placeholder", async ({ page }) => {
      await page.goto("/privacy.html");

      const siteText = normalizeText(await page.locator("main").innerText());

      expect(siteText).toContain(approvedEnquirySentence);
      expect(siteText).not.toContain(mockupEnquiryPlaceholder);
      expect(siteText).not.toContain("שירות קבלת הפניות ומשך השמירה");
   });
});

test.describe("requirement 2 - word-level content", () => {
   test("testimonials have identical words, except the third which is the approved new testimonial and the empty fourth card which is gone", async ({ page }) => {
      const mockupTexts = await readMockupWordLevel(page, '[data-page="home"] .testimonial');
      const siteTexts = await readSiteWordLevel(page, "/index.html", ".testimonial");
      const approvedThirdText = [...approvedThirdTestimonial.paragraphs, approvedThirdTestimonial.author].join(" ");
      const expectedTexts = [...mockupTexts.slice(0, 2), approvedThirdText];

      expect(mockupTexts.slice(2).map(normalizeText)).toEqual(["", ""]);
      expectSameWords(siteTexts, expectedTexts);
   });

   test("service cards have identical words", async ({ page }) => {
      const mockupTexts = await readMockupWordLevel(page, '[data-page="services"] .service-card');
      const siteTexts = await readSiteWordLevel(page, "/services.html", ".service-card-content");

      expectSameWords(siteTexts, mockupTexts);
   });

   test("faq questions and answers have identical words", async ({ page }) => {
      const mockupTexts = await readMockupWordLevel(page, '[data-page="faq"] details');
      const siteTexts = await readSiteWordLevel(page, "/faq.html", ".faq details");

      expectSameWords(siteTexts, mockupTexts);
   });
});
