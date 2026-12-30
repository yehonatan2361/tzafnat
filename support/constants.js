import path from "node:path";
import { fileURLToPath } from "node:url";

export const testsDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const siteRoot = path.resolve(testsDirectory, "..", "..");
export const mockupFile = path.join(testsDirectory, "support", "approved-content.html");
export const serverHost = "127.0.0.1";
export const serverPort = Number(process.env.SITE_TEST_PORT || 47613);
export const serverOrigin = `http://${serverHost}:${serverPort}`;

export const sitePages = [
   { key: "home", file: "index.html", route: "/index.html", dataPage: "home", menuLabel: "דף הבית" },
   { key: "services", file: "services.html", route: "/services.html", dataPage: "services", menuLabel: "שירותי הנה״ח" },
   { key: "contact", file: "contact.html", route: "/contact.html", dataPage: "contact", menuLabel: "יצירת קשר" },
   { key: "faq", file: "faq.html", route: "/faq.html", dataPage: "faq", menuLabel: "שאלות ותשובות" },
   { key: "privacy", file: "privacy.html", route: "/privacy.html", dataPage: "privacy", menuLabel: null },
   { key: "notFound", file: "404.html", route: "/404.html", dataPage: "not-found", menuLabel: null }
];

export const mainPages = sitePages.filter(page => ["home", "services", "contact", "faq"].includes(page.key));
export const indexablePages = sitePages.filter(page => page.key !== "notFound");
export const contentPages = sitePages.filter(page => page.key !== "notFound");

export const phoneHref = "tel:+972508858483";
export const emailHref = "mailto:tzafnatduchan@gmail.com";
export const testGoogleAnalyticsId = "G-TEST123";
export const googleAnalyticsMeasurementId = "G-3P04FSRP3B";
export const stubEmailEndpointUrl = "https://forms.example.test/submit";
export const expectedSiteOrigin = "https://tzafnat-duchan.com";
export const testEmailAccessKey = "test-access-key-0000";
export const emailDestinationConfig = { destination: "email", emailEndpointUrl: stubEmailEndpointUrl, emailAccessKey: testEmailAccessKey };
export const forbiddenOldDomain = "example.co.il";
