import { expect } from "@playwright/test";
import { selectors } from "./page-helpers.js";

export const validFormValues = {
   name: "דנה לוי",
   phone: "050-1234567",
   email: "dana.test@example.co.il",
   message: "אשמח לשמוע על פתיחת תיק לעוסק פטור"
};

export const fieldIds = { name: "#full-name", phone: "#phone", email: "#email", message: "#message", consent: "#consent" };

export const expectedErrorTexts = {
   "full-name": "נא למלא שם",
   phone: "נא למלא מספר טלפון תקין, למשל 050-1234567",
   email: "נא למלא כתובת אימייל תקינה, למשל name@example.com",
   consent: "יש לאשר את מדיניות הפרטיות"
};

export const submitButton = page => page.locator(`${selectors.form} button[type="submit"]`);

export async function fillContactForm(page, overrides = {}, { shouldConsent = true } = {}) {
   const values = { ...validFormValues, ...overrides };
   await page.locator(fieldIds.name).fill(values.name);
   await page.locator(fieldIds.phone).fill(values.phone);
   await page.locator(fieldIds.email).fill(values.email);
   await page.locator(fieldIds.message).fill(values.message);
   if (shouldConsent) await page.locator(fieldIds.consent).check();
   return values;
}

export async function submitContactForm(page) {
   await submitButton(page).click();
}

export async function expectFormValuesKept(page, values) {
   await expect(page.locator(fieldIds.name)).toHaveValue(values.name);
   await expect(page.locator(fieldIds.phone)).toHaveValue(values.phone);
   await expect(page.locator(fieldIds.email)).toHaveValue(values.email);
   await expect(page.locator(fieldIds.message)).toHaveValue(values.message);
   await expect(page.locator(fieldIds.consent)).toBeChecked();
}

export function digitsOf(text) {
   return text.replace(/\D/g, "");
}
