import { test as siteTest, expect } from "./fixtures.js";
import { connectPhone } from "./phone-device.js";

async function silenceTranslateOffer(context) {
   await context.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
         const translateOptOut = document.createElement("meta");
         translateOptOut.name = "google";
         translateOptOut.content = "notranslate";
         document.head.append(translateOptOut);
      });
   });
}

export const test = siteTest.extend({
   phone: [
      async ({}, use) => {
         const phone = await connectPhone();
         await use(phone);
         await phone.close();
      },
      { scope: "worker", timeout: 60000 }
   ],
   context: async ({ phone }, use) => {
      const context = await phone.launchCleanBrowser();
      await silenceTranslateOffer(context);
      await use(context);
      await context.close();
      await phone.rotate(0);
   },
   page: async ({ context, phone }, use) => {
      const page = context.pages()[0] ?? await context.newPage();
      await phone.measureScreen(page);
      await use(page);
   }
});

export { expect };
