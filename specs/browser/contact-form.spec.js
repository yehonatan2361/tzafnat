import { test, expect } from "../../support/fixtures.js";
import { emailDestinationConfig, stubEmailEndpointUrl, testEmailAccessKey } from "../../support/constants.js";
import { installPausedClock, removeAbortSignalTimeout, selectors } from "../../support/page-helpers.js";
import { expectedContactFormOrder, expectedFormSubject } from "../../support/spec-data.js";
import {
   collectPostedFields,
   collectPostedValues,
   configureSite,
   respondBadGateway,
   respondBadRequest,
   respondEmptyBody,
   respondEmptyObject,
   respondForbidden,
   respondNetworkFailure,
   respondNotJson,
   respondOk,
   respondOkFlagOnly,
   respondServerError,
   respondSuccessAsNumber,
   respondSuccessAsText,
   respondSuccessFalse,
   respondSuccessTrue,
   respondSuccessTrueWithErrorStatus,
   respondTooManyRequests,
   stubEmailEndpoint
} from "../../support/site-config.js";
import { installTimeoutThroughTimers } from "../../support/privacy-dialog-helpers.js";
import {
   digitsOf,
   expectFormValuesKept,
   expectedErrorTexts,
   fieldIds,
   fillContactForm,
   submitButton,
   submitContactForm,
   validFormValues
} from "../../support/contact-form-helpers.js";

const notSentPattern = /לא נשלח|טרם נשלח/;
const failurePattern = /לא נשלח|נכשל|שגיאה|לא הצלחנו|בעיה|תקלה/;
const invalidFieldIds = ["full-name", "phone", "email", "consent"];

async function expectEmailErrorState(page, isInvalid) {
   const errorText = (await page.locator("#email-error").innerText()).trim();
   if (isInvalid) {
      expect(errorText).toBe(expectedErrorTexts.email);
      await expect(page.locator(fieldIds.email)).toHaveAttribute("aria-invalid", "true");
   } else {
      expect(errorText).toBe("");
      await expect(page.locator(fieldIds.email)).not.toHaveAttribute("aria-invalid", "true");
   }
}

async function expectPhoneErrorState(page, isInvalid) {
   const errorText = (await page.locator("#phone-error").innerText()).trim();
   if (isInvalid) {
      expect(errorText).toBe(expectedErrorTexts.phone);
      await expect(page.locator(fieldIds.phone)).toHaveAttribute("aria-invalid", "true");
   } else {
      expect(errorText).toBe("");
      await expect(page.locator(fieldIds.phone)).not.toHaveAttribute("aria-invalid", "true");
   }
}

test.describe("requirement 7 - form basics", () => {
   test.beforeEach(async ({ page }) => {
      await page.goto("/contact.html");
   });

   test("form uses the post method", async ({ page }) => {
      expect(((await page.locator(selectors.form).getAttribute("method")) || "").toLowerCase()).toBe("post");
   });

   test("no error is shown before the first submit", async ({ page }) => {
      for (const fieldId of invalidFieldIds) {
         expect((await page.locator(`#${fieldId}-error`).innerText()).trim()).toBe("");
      }
      await expect(page.locator(selectors.thanks)).toBeHidden();
   });

   test("every field has a visible label", async ({ page }) => {
      for (const fieldSelector of Object.values(fieldIds)) {
         const fieldId = fieldSelector.slice(1);
         await expect(page.locator(`label[for="${fieldId}"]`)).toBeVisible();
      }
   });

   test("message field is optional", async ({ page }) => {
      await expect(page.locator(fieldIds.message)).not.toHaveAttribute("required", /.*/);
      await expect(page.locator(fieldIds.message)).not.toHaveAttribute("aria-required", "true");
   });
});

test.describe("requirement 7 - empty submit", () => {
   test.beforeEach(async ({ page }) => {
      await page.goto("/contact.html");
      await submitContactForm(page);
   });

   test("shows the mockup error text for every required field", async ({ page }) => {
      for (const fieldId of invalidFieldIds) {
         await expect(page.locator(`#${fieldId}-error`)).toHaveText(expectedErrorTexts[fieldId]);
      }
   });

   test("marks every required field aria-invalid", async ({ page }) => {
      for (const fieldId of invalidFieldIds) {
         await expect(page.locator(`#${fieldId}`)).toHaveAttribute("aria-invalid", "true");
      }
   });

   test("does not mark the optional message field invalid", async ({ page }) => {
      await expect(page.locator(fieldIds.message)).not.toHaveAttribute("aria-invalid", "true");
   });

   test("moves focus to the first invalid field", async ({ page }) => {
      await expect(page.locator(fieldIds.name)).toBeFocused();
   });

   test("does not show the thank-you message and keeps the form visible", async ({ page }) => {
      await expect(page.locator(selectors.thanks)).toBeHidden();
      await expect(page.locator(selectors.form)).toBeVisible();
   });

   test("announces the errors through alert regions", async ({ page }) => {
      for (const fieldId of invalidFieldIds) {
         await expect(page.locator(`#${fieldId}-error`)).toHaveAttribute("role", "alert");
         await expect(page.locator(`#${fieldId}`)).toHaveAttribute("aria-describedby", new RegExp(`${fieldId}-error`));
      }
   });

   test("clears the name error once a name is typed", async ({ page }) => {
      await page.locator(fieldIds.name).fill("דנה");

      await expect(page.locator("#full-name-error")).toHaveText("");
      await expect(page.locator(fieldIds.name)).not.toHaveAttribute("aria-invalid", "true");
      await expect(page.locator("#phone-error")).toHaveText(expectedErrorTexts.phone);
   });

   test("clears the phone error once a valid phone is typed", async ({ page }) => {
      await page.locator(fieldIds.phone).fill("0501234567");

      await expect(page.locator("#phone-error")).toHaveText("");
      await expect(page.locator(fieldIds.phone)).not.toHaveAttribute("aria-invalid", "true");
   });

   test("clears the email error once a valid email is typed", async ({ page }) => {
      await page.locator(fieldIds.email).fill("a@b.co");

      await expect(page.locator("#email-error")).toHaveText("");
      await expect(page.locator(fieldIds.email)).not.toHaveAttribute("aria-invalid", "true");
   });

   test("clears the consent error once the box is checked", async ({ page }) => {
      await page.locator(fieldIds.consent).check();

      await expect(page.locator("#consent-error")).toHaveText("");
      await expect(page.locator(fieldIds.consent)).not.toHaveAttribute("aria-invalid", "true");
   });

   test("keeps an invalid field flagged while its value is still invalid", async ({ page }) => {
      await page.locator(fieldIds.email).fill("a@b");

      await expect(page.locator("#email-error")).toHaveText(expectedErrorTexts.email);
   });
});

test.describe("requirement 7 - focus follows the first invalid field", () => {
   const steps = [
      { filled: [], expectedFocus: fieldIds.name },
      { filled: ["name"], expectedFocus: fieldIds.phone },
      { filled: ["name", "phone"], expectedFocus: fieldIds.email },
      { filled: ["name", "phone", "email"], expectedFocus: fieldIds.consent }
   ];

   for (const step of steps) {
      test(`with ${step.filled.length} valid fields focus lands on ${step.expectedFocus}`, async ({ page }) => {
         await page.goto("/contact.html");
         for (const fieldName of step.filled) await page.locator(fieldIds[fieldName]).fill(validFormValues[fieldName]);

         await submitContactForm(page);

         await expect(page.locator(step.expectedFocus)).toBeFocused();
      });
   }
});

test.describe("requirement 7 - email validation", () => {
   const validEmails = ["a@b.co", "first.last@sub.domain.co.il", "first+tag@example.com"];
   const invalidEmails = [
      ["has no at sign", "danaexample.co.il"],
      ["has no dot in the domain", "dana@example"],
      ["contains a space", "da na@example.co.il"],
      ["has two at signs", "dana@@example.co.il"],
      ["has a second at sign in the domain", "dana@exa@mple.co.il"],
      ["ends with a dot", "dana@example.co."],
      ["has no local part", "@example.co.il"],
      ["has an empty domain label", "dana@.co.il"]
   ];

   for (const email of validEmails) {
      test(`accepts ${email}`, async ({ page }) => {
         await page.goto("/contact.html");
         await fillContactForm(page, { email });

         await submitContactForm(page);

         await expectEmailErrorState(page, false);
      });
   }

   for (const [description, email] of invalidEmails) {
      test(`rejects an email that ${description}`, async ({ page }) => {
         await page.goto("/contact.html");
         await fillContactForm(page, { email });

         await submitContactForm(page);

         await expectEmailErrorState(page, true);
         await expect(page.locator(fieldIds.email)).toBeFocused();
         await expect(page.locator(selectors.thanks)).toBeHidden();
      });
   }
});

test.describe("requirement 7 - phone validation", () => {
   const validPhones = ["050-8858483", "0508858483", "+972508858483", "02-5555555", "050 885 8483"];
   const invalidPhones = [
      ["contains letters", "05o8858483"],
      ["is far too short", "12345"],
      ["is far too long", "050885848300000"],
      ["has no leading zero or country code", "508858483"],
      ["is only punctuation", "---"],
      ["is plain text", "אין לי טלפון"]
   ];

   for (const phone of validPhones) {
      test(`accepts ${phone}`, async ({ page }) => {
         await page.goto("/contact.html");
         await fillContactForm(page, { phone });

         await submitContactForm(page);

         await expectPhoneErrorState(page, false);
      });
   }

   for (const [description, phone] of invalidPhones) {
      test(`rejects a phone that ${description}`, async ({ page }) => {
         await page.goto("/contact.html");
         await fillContactForm(page, { phone });

         await submitContactForm(page);

         await expectPhoneErrorState(page, true);
         await expect(page.locator(fieldIds.phone)).toBeFocused();
      });
   }
});

test.describe("requirement 7 - name, message and consent", () => {
   test("rejects a name made only of spaces", async ({ page }) => {
      await page.goto("/contact.html");
      await fillContactForm(page, { name: "   " });

      await submitContactForm(page);

      await expect(page.locator("#full-name-error")).toHaveText(expectedErrorTexts["full-name"]);
      await expect(page.locator(fieldIds.name)).toBeFocused();
   });

   test("accepts a Hebrew name with a hyphen and a geresh", async ({ page }) => {
      await page.goto("/contact.html");
      await fillContactForm(page, { name: "ג׳ון בן-דוד" });

      await submitContactForm(page);

      await expect(page.locator("#full-name-error")).toHaveText("");
   });

   test("accepts an empty message", async ({ page }) => {
      await page.goto("/contact.html");
      await fillContactForm(page, { message: "" });

      await submitContactForm(page);

      await expect(page.locator(selectors.formStatus)).toBeVisible();
      for (const fieldId of invalidFieldIds) {
         await expect(page.locator(`#${fieldId}-error`)).toHaveText("");
      }
   });

   test("requires the consent box", async ({ page }) => {
      await page.goto("/contact.html");
      await fillContactForm(page, {}, { shouldConsent: false });

      await submitContactForm(page);

      await expect(page.locator("#consent-error")).toHaveText(expectedErrorTexts.consent);
      await expect(page.locator(fieldIds.consent)).toBeFocused();
      await expect(page.locator(selectors.thanks)).toBeHidden();
      await expect(page.locator("#full-name-error")).toHaveText("");
   });

   test("links the consent label to the privacy page", async ({ page }) => {
      await page.goto("/contact.html");

      const href = await page.locator('label[for="consent"] a').evaluate(link => link.href);

      expect(new URL(href).pathname).toMatch(/^\/privacy(\.html)?$/);
   });
});

test.describe("requirement 7 - unconfigured destination", () => {
   test.beforeEach(async ({ page }) => {
      await configureSite(page.context());
   });

   test("a valid submit shows the not-sent notice with phone and email links and no thanks", async ({ page, network }) => {
      await page.goto("/contact.html");
      const values = await fillContactForm(page);
      const requestsBefore = network.requests.length;

      await submitContactForm(page);

      const status = page.locator(selectors.formStatus);
      await expect(status).toBeVisible();
      await expect(status).toHaveText(notSentPattern);
      await expect(status.locator('a[href^="tel:"]')).toHaveCount(1);
      await expect(status.locator('a[href^="mailto:"]')).toHaveCount(1);
      await expect(page.locator(selectors.thanks)).toBeHidden();
      await expectFormValuesKept(page, values);
      expect(network.requests.length).toBe(requestsBefore);
      expect(network.postRequests()).toEqual([]);
   });

   test("the notice links point at the real phone and email", async ({ page }) => {
      await page.goto("/contact.html");
      await fillContactForm(page);

      await submitContactForm(page);

      const status = page.locator(selectors.formStatus);
      expect(digitsOf(await status.locator('a[href^="tel:"]').getAttribute("href"))).toBe("972508858483");
      await expect(status.locator('a[href^="mailto:"]')).toHaveAttribute("href", /^mailto:tzafnatduchan@gmail\.com/);
   });

   test("the notice is announced to assistive technology", async ({ page }) => {
      await page.goto("/contact.html");
      await fillContactForm(page);

      await submitContactForm(page);

      const role = await page.locator(selectors.formStatus).getAttribute("role");
      const ariaLive = await page.locator(selectors.formStatus).getAttribute("aria-live");
      expect(["status", "alert"].includes(role) || ["polite", "assertive"].includes(ariaLive)).toBe(true);
   });

   test("the notice has no text before any submit", async ({ page }) => {
      await page.goto("/contact.html");

      expect(((await page.locator(selectors.formStatus).textContent()) || "").trim()).toBe("");
   });
});

test.describe("requirement 7 - email destination", () => {
   async function configureEmail(page, respondRef) {
      await configureSite(page.context(), { contactForm: emailDestinationConfig });
      return stubEmailEndpoint(page.context(), stubEmailEndpointUrl, (route, corsHeaders) => respondRef.current(route, corsHeaders));
   }

   test("a 200 answer shows the thank-you once and posts the typed fields", async ({ page }) => {
      const received = await configureEmail(page, { current: respondOk });
      await page.goto("/contact.html");
      const values = await fillContactForm(page);

      await submitContactForm(page);

      await expect(page.locator(selectors.thanks)).toBeVisible();
      await expect(page.locator(selectors.thanks)).toContainText("תודה!");
      await expect(page.locator(selectors.form)).toBeHidden();
      await expect(page.getByText("תודה!")).toHaveCount(1);
      expect(received).toHaveLength(1);
      expect(received[0].method).toBe("POST");
      const postedValues = collectPostedValues(received[0].body);
      expect(postedValues).toContain(values.name);
      expect(postedValues).toContain(values.email);
      expect(postedValues).toContain(values.message);
      expect(postedValues.map(digitsOf)).toContain(digitsOf(values.phone));
   });

   test("a 200 answer does not leave the not-sent notice visible", async ({ page }) => {
      await configureEmail(page, { current: respondOk });
      await page.goto("/contact.html");
      await fillContactForm(page);

      await submitContactForm(page);

      await expect(page.locator(selectors.thanks)).toBeVisible();
      await expect(page.locator(selectors.formStatus)).toBeHidden();
   });

   test("an invalid form posts nothing", async ({ page }) => {
      const received = await configureEmail(page, { current: respondOk });
      await page.goto("/contact.html");

      await submitContactForm(page);
      await expect(page.locator("#full-name-error")).toHaveText(expectedErrorTexts["full-name"]);

      expect(received).toEqual([]);
   });

   test("posts the configured access key as one access_key field together with the visitor fields", async ({ page }) => {
      const received = await configureEmail(page, { current: respondOk });
      await page.goto("/contact.html");
      const values = await fillContactForm(page);

      await submitContactForm(page);

      await expect(page.locator(selectors.thanks)).toBeVisible();
      expect(received).toHaveLength(1);
      const fields = collectPostedFields(received[0].body);
      expect(fields.filter(field => field.name === "access_key").map(field => field.value)).toEqual([testEmailAccessKey]);
      expect(fields.find(field => field.name === "name").value).toBe(values.name);
      expect(fields.find(field => field.name === "email").value).toBe(values.email);
      expect(fields.find(field => field.name === "message").value).toBe(values.message);
      expect(digitsOf(fields.find(field => field.name === "phone").value)).toBe(digitsOf(values.phone));
   });

   test("posts to the configured endpoint address", async ({ page }) => {
      const received = await configureEmail(page, { current: respondOk });
      await page.goto("/contact.html");
      await fillContactForm(page);

      await submitContactForm(page);

      await expect(page.locator(selectors.thanks)).toBeVisible();
      expect(received.map(request => request.url)).toEqual([stubEmailEndpointUrl]);
   });

   test("a 200 answer whose body says success true shows the thank-you", async ({ page }) => {
      await configureEmail(page, { current: respondSuccessTrue });
      await page.goto("/contact.html");
      await fillContactForm(page);

      await submitContactForm(page);

      await expect(page.locator(selectors.thanks)).toBeVisible();
      await expect(page.locator(selectors.formStatus)).toBeHidden();
   });

   test("a 200 answer whose body says success false shows the not-sent notice, no thank-you and keeps the typed values", async ({ page }) => {
      const received = await configureEmail(page, { current: respondSuccessFalse });
      await page.goto("/contact.html");
      const values = await fillContactForm(page);

      await submitContactForm(page);

      const status = page.locator(selectors.formStatus);
      await expect(status).toBeVisible();
      await expect(status).toContainText("הפנייה לא נשלחה.");
      await expect(status).not.toContainText("תודה");
      await expect(status.locator('a[href^="tel:"]')).toHaveCount(1);
      await expect(status.locator('a[href^="mailto:"]')).toHaveCount(1);
      await expect(page.locator(selectors.thanks)).toBeHidden();
      await expect(page.locator(selectors.form)).toBeVisible();
      await expectFormValuesKept(page, values);
      await expect(submitButton(page)).toBeEnabled();
      expect(received).toHaveLength(1);
   });

   for (const [description, respond] of [["a 500 answer", respondServerError], ["a network failure", respondNetworkFailure]]) {
      test(`${description} shows no thank-you, an honest message and keeps the typed values`, async ({ page }) => {
         const received = await configureEmail(page, { current: respond });
         await page.goto("/contact.html");
         const values = await fillContactForm(page);

         await submitContactForm(page);

         const status = page.locator(selectors.formStatus);
         await expect(status).toBeVisible();
         await expect(status).toHaveText(failurePattern);
         await expect(status).not.toContainText("תודה");
         await expect(page.locator(selectors.thanks)).toBeHidden();
         await expect(page.locator(selectors.form)).toBeVisible();
         await expectFormValuesKept(page, values);
         await expect(submitButton(page)).toBeEnabled();
         expect(received.length).toBeLessThanOrEqual(1);
      });

      test(`${description} leaves the button usable so a retry can succeed`, async ({ page }) => {
         const respondRef = { current: respond };
         const received = await configureEmail(page, respondRef);
         await page.goto("/contact.html");
         await fillContactForm(page);
         await submitContactForm(page);
         await expect(page.locator(selectors.formStatus)).toBeVisible();

         respondRef.current = respondOk;
         await submitContactForm(page);

         await expect(page.locator(selectors.thanks)).toBeVisible();
         expect(received.length).toBeGreaterThanOrEqual(1);
      });
   }
});

test.describe("requirement 7 - email destination that is not fully connected", () => {
   const notConnectedPattern = /הפנייה לא נשלחה: הטופס עדיין לא מחובר/;
   const incompleteConfigurations = [
      ["an endpoint address but an empty access key", { destination: "email", emailEndpointUrl: stubEmailEndpointUrl, emailAccessKey: "" }],
      ["an access key but an empty endpoint address", { destination: "email", emailEndpointUrl: "", emailAccessKey: testEmailAccessKey }],
      ["an endpoint address and a key but no email destination", { destination: "", emailEndpointUrl: stubEmailEndpointUrl, emailAccessKey: testEmailAccessKey }]
   ];

   for (const [description, contactForm] of incompleteConfigurations) {
      test(`with ${description} a valid submit shows the not-connected notice and sends nothing`, async ({ page, network }) => {
         await configureSite(page.context(), { contactForm });
         const received = await stubEmailEndpoint(page.context(), stubEmailEndpointUrl, respondOk);
         await page.goto("/contact.html");
         const values = await fillContactForm(page);
         const requestsBefore = network.requests.length;

         await submitContactForm(page);

         const status = page.locator(selectors.formStatus);
         await expect(status).toBeVisible();
         await expect(status).toHaveText(notConnectedPattern);
         await expect(status.locator('a[href^="tel:"]')).toHaveCount(1);
         await expect(status.locator('a[href^="mailto:"]')).toHaveCount(1);
         await expect(page.locator(selectors.thanks)).toBeHidden();
         await expectFormValuesKept(page, values);
         expect(received).toEqual([]);
         expect(network.postRequests()).toEqual([]);
         expect(network.requests.length).toBe(requestsBefore);
      });
   }
});

test.describe("requirement 7 - whatsapp destination", () => {
   const whatsappNumber = "972501234567";

   test("opens wa.me with the typed fields and shows no thank-you", async ({ page, context }) => {
      await configureSite(context, { contactForm: { destination: "whatsapp", whatsappNumber } });
      await context.route(/^https:\/\/(wa\.me|api\.whatsapp\.com)\//, route => route.fulfill({ status: 200, contentType: "text/html", body: "<html><body>stub whatsapp</body></html>" }));
      await page.goto("/contact.html");
      const values = await fillContactForm(page);

      await submitContactForm(page);

      await expect.poll(() => context.pages().map(candidate => candidate.url()).find(url => /^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(url))).toBeTruthy();
      const targetUrl = new URL(context.pages().map(candidate => candidate.url()).find(url => /^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(url)));
      const targetNumber = targetUrl.hostname === "wa.me" ? targetUrl.pathname.slice(1) : targetUrl.searchParams.get("phone");
      expect(digitsOf(targetNumber)).toBe(whatsappNumber);
      const text = targetUrl.searchParams.get("text");
      expect(text).toContain(values.name);
      expect(text).toContain(values.email);
      expect(text).toContain(values.message);
      expect(digitsOf(text)).toMatch(/0501234567|972501234567/);
      if (page.url().startsWith("http://127.0.0.1")) await expect(page.locator(selectors.thanks)).toBeHidden();
   });

   test("an invalid form opens nothing", async ({ page, context }) => {
      await configureSite(context, { contactForm: { destination: "whatsapp", whatsappNumber } });
      await page.goto("/contact.html");

      await submitContactForm(page);
      await expect(page.locator("#full-name-error")).toHaveText(expectedErrorTexts["full-name"]);

      expect(context.pages()).toHaveLength(1);
   });
});

test.describe("requirement 2 - order of the form", () => {
   test("the elements follow each other in the approved order in the document", async ({ page }) => {
      await page.goto("/contact.html");

      const positions = await page.evaluate(selectors => {
         const form = document.getElementById("contact-form");
         return selectors.map(selector => ({ selector, element: form.querySelector(selector) })).map(({ selector, element }, index, all) => ({
            selector,
            isFound: Boolean(element),
            isBeforeNext: index === all.length - 1 || Boolean(element && all[index + 1].element && element.compareDocumentPosition(all[index + 1].element) & Node.DOCUMENT_POSITION_FOLLOWING)
         }));
      }, expectedContactFormOrder);

      expect(positions.filter(position => !position.isFound).map(position => position.selector)).toEqual([]);
      expect(positions.filter(position => !position.isBeforeNext).map(position => position.selector)).toEqual([]);
   });

   for (const [width, height] of [[1280, 720], [390, 844]]) {
      test(`the promises, the consent line, the fee note and the send button appear top to bottom at ${width} wide`, async ({ page }) => {
         await page.setViewportSize({ width, height });
         await page.goto("/contact.html");

         const tops = await page.evaluate(() => ({
            message: document.querySelector("#message").getBoundingClientRect().bottom,
            promises: document.querySelector("ul.promises").getBoundingClientRect().top,
            consent: document.querySelector(".consent").getBoundingClientRect().top,
            feeNote: document.querySelector("p.fee-note").getBoundingClientRect().top,
            submit: document.querySelector("#contact-form button[type='submit']").getBoundingClientRect().top
         }));

         expect(tops.message).toBeLessThanOrEqual(tops.promises);
         expect(tops.promises).toBeLessThan(tops.consent);
         expect(tops.consent).toBeLessThan(tops.feeNote);
         expect(tops.feeNote).toBeLessThan(tops.submit);
      });
   }
});

test.describe("requirement 7 - hidden fields for Web3Forms", () => {
   test.beforeEach(async ({ page }) => {
      await page.goto("/contact.html");
   });

   test("the form carries the subject as a hidden field", async ({ page }) => {
      const subject = page.locator(`${selectors.form} input[name="subject"]`);

      await expect(subject).toHaveCount(1);
      await expect(subject).toHaveAttribute("type", "hidden");
      await expect(subject).toHaveValue(expectedFormSubject);
   });

   test("the form carries one unchecked botcheck checkbox that visitors cannot see or reach", async ({ page }) => {
      const botcheck = page.locator(`${selectors.form} input[name="botcheck"]`);

      await expect(botcheck).toHaveCount(1);
      await expect(botcheck).toHaveAttribute("type", "checkbox");
      await expect(botcheck).toHaveAttribute("hidden", "");
      await expect(botcheck).toHaveAttribute("tabindex", "-1");
      await expect(botcheck).not.toHaveAttribute("autocomplete");
      await expect(botcheck).not.toBeChecked();
      await expect(botcheck).toBeHidden();
   });

   test("the hidden fields add no visible text or label to the form", async ({ page }) => {
      await expect(page.locator(`${selectors.form} label[for="botcheck"]`)).toHaveCount(0);
      await expect(page.locator(`${selectors.form} input[name="subject"]`)).not.toBeVisible();
   });
});

test.describe("requirement 7 - what is posted to Web3Forms", () => {
   async function configureEmail(page, respond) {
      await configureSite(page.context(), { contactForm: emailDestinationConfig });
      return stubEmailEndpoint(page.context(), stubEmailEndpointUrl, respond);
   }

   test("posts the subject next to the typed fields", async ({ page }) => {
      const received = await configureEmail(page, respondOk);
      await page.goto("/contact.html");
      await fillContactForm(page);

      await submitContactForm(page);

      await expect(page.locator(selectors.thanks)).toBeVisible();
      const fields = collectPostedFields(received[0].body);
      expect(fields.filter(field => field.name === "subject").map(field => field.value)).toEqual([expectedFormSubject]);
   });

   test("posts no botcheck field while the checkbox is unchecked", async ({ page }) => {
      const received = await configureEmail(page, respondOk);
      await page.goto("/contact.html");
      await fillContactForm(page);

      await submitContactForm(page);

      await expect(page.locator(selectors.thanks)).toBeVisible();
      expect(collectPostedFields(received[0].body).map(field => field.name)).not.toContain("botcheck");
   });
});

test.describe("requirement 7 - the thanks message needs success true", () => {
   async function configureEmail(page, respond) {
      await configureSite(page.context(), { contactForm: emailDestinationConfig });
      return stubEmailEndpoint(page.context(), stubEmailEndpointUrl, respond);
   }

   test("an answer of success true shows the thanks message and no notice", async ({ page }) => {
      await configureEmail(page, respondSuccessTrue);
      await page.goto("/contact.html");
      await fillContactForm(page);

      await submitContactForm(page);

      await expect(page.locator(selectors.thanks)).toBeVisible();
      await expect(page.locator(selectors.formStatus)).toBeHidden();
   });

   const notSentAnswers = [
      ["a 200 answer with only ok true", respondOkFlagOnly],
      ["a 200 answer with an empty object", respondEmptyObject],
      ["a 200 answer that is not json", respondNotJson],
      ["a 200 answer with an empty body", respondEmptyBody],
      ["a 200 answer with success as the text true", respondSuccessAsText],
      ["a 200 answer with success as the number one", respondSuccessAsNumber],
      ["a 200 answer with success false", respondSuccessFalse],
      ["a 400 answer", respondBadRequest],
      ["a 403 answer", respondForbidden],
      ["a 429 answer", respondTooManyRequests],
      ["a 500 answer", respondServerError],
      ["a 502 answer", respondBadGateway],
      ["a 500 answer whose body says success true", respondSuccessTrueWithErrorStatus],
      ["a network failure", respondNetworkFailure]
   ];

   for (const [description, respond] of notSentAnswers) {
      test(`${description} shows the not-sent notice, no thanks, and keeps the typed text`, async ({ page }) => {
         const received = await configureEmail(page, respond);
         await page.goto("/contact.html");
         const values = await fillContactForm(page);

         await submitContactForm(page);

         const status = page.locator(selectors.formStatus);
         await expect(status).toBeVisible();
         await expect(status).toContainText("הפנייה לא נשלחה.");
         await expect(status).not.toContainText("תודה");
         await expect(status.locator('a[href^="tel:"]')).toHaveCount(1);
         await expect(status.locator('a[href^="mailto:"]')).toHaveCount(1);
         await expect(page.locator(selectors.thanks)).toBeHidden();
         await expect(page.locator(selectors.form)).toBeVisible();
         await expectFormValuesKept(page, values);
         await expect(submitButton(page)).toBeEnabled();
         expect(received.length).toBeLessThanOrEqual(1);
      });
   }

   test("after a not-sent answer a later success true still shows the thanks message", async ({ page }) => {
      const state = { respond: respondEmptyObject };
      await configureEmail(page, (route, corsHeaders) => state.respond(route, corsHeaders));
      await page.goto("/contact.html");
      await fillContactForm(page);
      await submitContactForm(page);
      await expect(page.locator(selectors.formStatus)).toContainText("הפנייה לא נשלחה.");

      state.respond = respondSuccessTrue;
      await submitContactForm(page);

      await expect(page.locator(selectors.thanks)).toBeVisible();
   });
});

test.describe("requirement 7 - no key means no request", () => {
   test("the shipped configuration posts only to Web3Forms and shows the not-sent notice when that fails", async ({ page, network }) => {
      await page.goto("/contact.html");
      const values = await fillContactForm(page);
      network.reset();

      await submitContactForm(page);

      await expect(page.locator(selectors.formStatus)).toHaveText(/הפנייה לא נשלחה/);
      await expectFormValuesKept(page, values);
      expect(network.blockedExternalUrls).toEqual(["https://api.web3forms.com/submit"]);
      expect(network.postRequests()).toHaveLength(1);
   });

   test("an empty key with an email destination sends nothing and keeps the typed text", async ({ page, network }) => {
      await configureSite(page.context(), { contactForm: { destination: "email", emailEndpointUrl: stubEmailEndpointUrl, emailAccessKey: "" } });
      const received = await stubEmailEndpoint(page.context(), stubEmailEndpointUrl, respondSuccessTrue);
      await page.goto("/contact.html");
      const values = await fillContactForm(page);

      await submitContactForm(page);

      await expect(page.locator(selectors.formStatus)).toHaveText(/הטופס עדיין לא מחובר/);
      await expectFormValuesKept(page, values);
      expect(received).toEqual([]);
      expect(network.postRequests()).toEqual([]);
   });
});

test.describe("requirement 7 - a send request that never gets an answer", () => {
   const sendTimeoutMilliseconds = 15000;

   test.beforeEach(async ({ page }) => {
      await installTimeoutThroughTimers(page);
      await installPausedClock(page);
      await configureSite(page.context(), { contactForm: emailDestinationConfig });
   });

   test("keeps waiting with a disabled button until fifteen seconds have passed", async ({ page }) => {
      await stubEmailEndpoint(page.context(), stubEmailEndpointUrl, () => new Promise(() => undefined));
      await page.goto("/contact.html");
      await fillContactForm(page);

      await submitContactForm(page);
      await expect(submitButton(page)).toBeDisabled();
      await page.clock.runFor(sendTimeoutMilliseconds - 1000);

      await expect(submitButton(page)).toBeDisabled();
      await expect(page.locator(selectors.formStatus)).toHaveText("");
      await expect(page.locator(selectors.thanks)).toBeHidden();
   });

   test("ends after fifteen seconds in the not-sent notice, keeps the typed text, enables the button and shows no thanks", async ({ page, network }) => {
      const received = await stubEmailEndpoint(page.context(), stubEmailEndpointUrl, () => new Promise(() => undefined));
      await page.goto("/contact.html");
      const values = await fillContactForm(page);
      await submitContactForm(page);
      await expect.poll(() => received.length).toBe(1);

      await page.clock.runFor(sendTimeoutMilliseconds + 500);

      const status = page.locator(selectors.formStatus);
      await expect(status).toContainText("הפנייה לא נשלחה.");
      await expect(status).not.toContainText("תודה");
      await expect(status.locator('a[href^="tel:"]')).toHaveCount(1);
      await expect(status.locator('a[href^="mailto:"]')).toHaveCount(1);
      await expect(page.locator(selectors.thanks)).toBeHidden();
      await expect(page.locator(selectors.form)).toBeVisible();
      await expectFormValuesKept(page, values);
      await expect(submitButton(page)).toBeEnabled();
      expect(received).toHaveLength(1);
      expect(network.requests.filter(request => request.url.includes("web3forms.com"))).toEqual([]);
   });
});

test.describe("requirement 7 - a browser without AbortSignal.timeout", () => {
   test("sends the enquiry and shows the thank-you message", async ({ page }) => {
      await removeAbortSignalTimeout(page);
      await configureSite(page.context(), { contactForm: emailDestinationConfig });
      const received = await stubEmailEndpoint(page.context(), stubEmailEndpointUrl, respondSuccessTrue);
      await page.goto("/contact.html");
      await fillContactForm(page);

      await submitContactForm(page);

      await expect(page.locator(selectors.thanks)).toBeVisible();
      expect(received).toHaveLength(1);
   });
});
