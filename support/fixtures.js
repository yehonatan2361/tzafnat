import { test as base, expect } from "@playwright/test";
import { serverOrigin } from "./constants.js";
import { serveShippedSiteConfigWithoutMeasurement } from "./site-config.js";

const mapsStubHtml = "<!DOCTYPE html><html lang=\"he\"><head><meta charset=\"utf-8\"><title>stub map</title></head><body>stub map</body></html>";
const gtagStubScript = [
   "window.__gtagStubLoadCount = (window.__gtagStubLoadCount || 0) + 1;",
   "try { sessionStorage.setItem(\"__gtagLoadedAtLogLength\", String(JSON.parse(sessionStorage.getItem(\"__dataLayerLog\") || \"[]\").length)); } catch (error) { window.__gtagStubLogError = true; }"
].join("\n");
const googleMeasurementHostPattern = /(^|\.)(googletagmanager|google-analytics|doubleclick|googleadservices|googlesyndication)\.(com|net)$|^analytics\.google\.com$/;

function isLocalUrl(url) {
   return url.origin === serverOrigin || ["file:", "data:", "blob:", "about:"].includes(url.protocol);
}

function handleExternalRequest(route, blockedExternalUrls) {
   const url = new URL(route.request().url());
   if (url.hostname === "www.google.com" && url.pathname.startsWith("/maps")) {
      return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: mapsStubHtml });
   }
   if (url.hostname.endsWith("googletagmanager.com")) {
      return route.fulfill({ status: 200, contentType: "application/javascript", body: gtagStubScript });
   }
   blockedExternalUrls.push(url.href);
   return route.abort("blockedbyclient");
}

export const test = base.extend({
   useShippedSiteConfig: [false, { option: true }],
   network: [
      async ({ context, useShippedSiteConfig }, use) => {
         const requests = [];
         const blockedExternalUrls = [];
         context.on("request", request => {
            requests.push({
               url: request.url(),
               method: request.method(),
               resourceType: request.resourceType(),
               postData: request.postData()
            });
         });
         if (!useShippedSiteConfig) await serveShippedSiteConfigWithoutMeasurement(context);
         await context.route(url => !isLocalUrl(url), route => handleExternalRequest(route, blockedExternalUrls));
         const network = {
            requests,
            blockedExternalUrls,
            reset() {
               requests.length = 0;
               blockedExternalUrls.length = 0;
            },
            tagManagerRequests() {
               return requests.filter(request => new URL(request.url).hostname.endsWith("googletagmanager.com"));
            },
            tagManagerScriptRequests() {
               return requests.filter(request => {
                  const url = new URL(request.url);
                  return url.hostname.endsWith("googletagmanager.com") && url.pathname === "/gtag/js";
               });
            },
            googleMeasurementRequests() {
               return requests.filter(request => googleMeasurementHostPattern.test(new URL(request.url).hostname));
            },
            postRequests() {
               return requests.filter(request => request.method === "POST");
            },
            thirdPartyRequests() {
               return requests.filter(request => {
                  const url = new URL(request.url);
                  return url.origin !== serverOrigin && ["http:", "https:"].includes(url.protocol);
               });
            }
         };
         await use(network);
      },
      { auto: true }
   ]
});

export { expect };
