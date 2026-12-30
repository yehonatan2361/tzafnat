import fs from "node:fs";
import path from "node:path";
import { expectedSiteOrigin, siteRoot } from "./constants.js";

export const siteConfigRoutePattern = /\/js\/site-config\.js(\?.*)?$/;

export function blankGoogleAnalyticsId(source) {
   return source.replace(/(googleAnalyticsId\s*:\s*)"[^"]*"/, "$1\"\"");
}

export function readShippedSiteConfigSource() {
   return fs.readFileSync(path.join(siteRoot, "js", "site-config.js"), "utf8");
}

export async function serveShippedSiteConfigWithoutMeasurement(context) {
   await context.route(siteConfigRoutePattern, route => route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: blankGoogleAnalyticsId(readShippedSiteConfigSource())
   }));
}

export async function configureSite(context, { googleAnalyticsId = "", siteOrigin = expectedSiteOrigin, contactForm = {} } = {}) {
   const siteConfig = {
      phoneDisplay: "050-8858483",
      phoneLink: "+972508858483",
      email: "tzafnatduchan@gmail.com",
      siteOrigin,
      contactForm: { destination: "", emailEndpointUrl: "", emailAccessKey: "", whatsappNumber: "", ...contactForm },
      googleAnalyticsId
   };
   await context.route(siteConfigRoutePattern, route => route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: `const siteConfig = ${JSON.stringify(siteConfig)};`
   }));
}

export async function stubEmailEndpoint(context, endpointUrl, respond) {
   const endpoint = new URL(endpointUrl);
   const corsHeaders = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "POST, OPTIONS"
   };
   const received = [];
   await context.route(`${endpoint.origin}/**`, async route => {
      const request = route.request();
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: corsHeaders });
      received.push({ url: request.url(), method: request.method(), headers: request.headers(), body: request.postData() });
      return respond(route, corsHeaders);
   });
   return received;
}

export const respondOk = (route, corsHeaders) => route.fulfill({
   status: 200,
   headers: corsHeaders,
   contentType: "application/json",
   body: JSON.stringify({ success: true, message: "Email sent successfully!" })
});

export const respondServerError = (route, corsHeaders) => route.fulfill({
   status: 500,
   headers: corsHeaders,
   contentType: "application/json",
   body: JSON.stringify({ ok: false })
});

export const respondNetworkFailure = route => route.abort("connectionfailed");

export function collectPostedValues(body) {
   if (!body) return [];
   try {
      const parsed = JSON.parse(body);
      return flattenValues(parsed);
   } catch {
      const params = new URLSearchParams(body);
      const values = [...params.values()];
      if (values.length > 0 && !body.includes("Content-Disposition")) return values;
      return [...body.matchAll(/Content-Disposition: form-data; name="[^"]*"\r?\n\r?\n([\s\S]*?)\r?\n--/g)].map(match => match[1]);
   }
}

function flattenValues(value) {
   if (value === null || value === undefined) return [];
   if (typeof value === "object") return Object.values(value).flatMap(flattenValues);
   return [String(value)];
}

export const respondSuccessFalse = (route, corsHeaders) => route.fulfill({
   status: 200,
   headers: corsHeaders,
   contentType: "application/json",
   body: JSON.stringify({ success: false, message: "Invalid access key" })
});

export const respondSuccessTrue = (route, corsHeaders) => route.fulfill({
   status: 200,
   headers: corsHeaders,
   contentType: "application/json",
   body: JSON.stringify({ success: true, message: "Email sent successfully!" })
});

export function collectPostedFields(body) {
   if (!body) return [];
   try {
      const parsed = JSON.parse(body);
      return Object.entries(parsed).map(([name, value]) => ({ name, value: String(value) }));
   } catch {
      if (body.includes("Content-Disposition")) {
         return [...body.matchAll(/Content-Disposition: form-data; name="([^"]*)"\r?\n\r?\n([\s\S]*?)\r?\n--/g)].map(match => ({ name: match[1], value: match[2] }));
      }
      return [...new URLSearchParams(body).entries()].map(([name, value]) => ({ name, value }));
   }
}

function jsonResponder(status, payload) {
   return (route, corsHeaders) => route.fulfill({
      status,
      headers: corsHeaders,
      contentType: "application/json",
      body: JSON.stringify(payload)
   });
}

export const respondOkFlagOnly = jsonResponder(200, { ok: true });
export const respondEmptyObject = jsonResponder(200, {});
export const respondSuccessAsText = jsonResponder(200, { success: "true" });
export const respondSuccessAsNumber = jsonResponder(200, { success: 1 });
export const respondBadRequest = jsonResponder(400, { success: false, message: "Missing required fields" });
export const respondForbidden = jsonResponder(403, { success: false, message: "Forbidden" });
export const respondTooManyRequests = jsonResponder(429, { success: false, message: "Too many requests" });
export const respondBadGateway = jsonResponder(502, { success: false });
export const respondSuccessTrueWithErrorStatus = jsonResponder(500, { success: true });

export const respondNotJson = (route, corsHeaders) => route.fulfill({
   status: 200,
   headers: corsHeaders,
   contentType: "text/html",
   body: "<html><body>ok</body></html>"
});

export const respondEmptyBody = (route, corsHeaders) => route.fulfill({
   status: 200,
   headers: corsHeaders,
   contentType: "application/json",
   body: ""
});
