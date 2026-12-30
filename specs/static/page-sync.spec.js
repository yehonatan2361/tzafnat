import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { siteRoot, sitePages, expectedSiteOrigin } from "../../support/constants.js";
import { readLink, readMeta } from "../../support/source-parser.js";
import {
   createSiteCopy,
   formatJsonLdTelephone,
   listChangedFiles,
   readAnchors,
   readContactBarAnchors,
   readJsonLd,
   readMainHtml,
   readPage,
   readSiteConfig,
   removeSiteCopy,
   runSyncScript,
   setConfigValue,
   snapshotDirectory,
   syncScriptPath,
   syncedRootFileNames
} from "../../support/sync-helpers.js";

const changedContact = {
   phoneDisplay: "052-7654321",
   phoneLink: "+972527654321",
   email: "new.office@example.test"
};
const originalContact = {
   phoneDisplay: "050-8858483",
   phoneLink: "+972508858483",
   email: "tzafnatduchan@gmail.com",
   jsonLdTelephone: "+972-50-885-8483"
};

function expectContactBar(html, contact, label) {
   const anchors = readContactBarAnchors(html);
   const phoneAnchor = anchors.find(anchor => (anchor.attributes.href || "").startsWith("tel:"));
   const emailAnchor = anchors.find(anchor => (anchor.attributes.href || "").startsWith("mailto:"));
   expect(phoneAnchor, `${label} phone link`).toBeDefined();
   expect(emailAnchor, `${label} email link`).toBeDefined();
   expect(phoneAnchor.attributes.href, `${label} tel href`).toBe(`tel:${contact.phoneLink}`);
   expect(phoneAnchor.text, `${label} phone text`).toBe(contact.phoneDisplay);
   expect(emailAnchor.attributes.href, `${label} mailto href`).toBe(`mailto:${contact.email}`);
   expect(emailAnchor.text, `${label} email text`).toBe(contact.email);
}

function expectContactPageCards(html, contact) {
   const cards = readAnchors(readMainHtml(html)).filter(anchor => /\bdetail\b/.test(anchor.attributes.class || ""));
   const phoneCard = cards.find(anchor => (anchor.attributes.href || "").startsWith("tel:"));
   const emailCard = cards.find(anchor => (anchor.attributes.href || "").startsWith("mailto:"));
   expect(phoneCard, "phone card").toBeDefined();
   expect(emailCard, "email card").toBeDefined();
   expect(phoneCard.attributes.href).toBe(`tel:${contact.phoneLink}`);
   expect(phoneCard.text.endsWith(contact.phoneDisplay)).toBe(true);
   expect(emailCard.attributes.href).toBe(`mailto:${contact.email}`);
   expect(emailCard.text.endsWith(contact.email)).toBe(true);
}

function expectPrivacyPhoneLink(html, contact) {
   const phoneLinks = readAnchors(readMainHtml(html)).filter(anchor => (anchor.attributes.href || "").startsWith("tel:"));
   expect(phoneLinks).toHaveLength(1);
   expect(phoneLinks[0].attributes.href).toBe(`tel:${contact.phoneLink}`);
   expect(phoneLinks[0].text).toBe(contact.phoneDisplay);
}

function expectPrivacyMailLink(html, contact) {
   const mailLinks = readAnchors(readMainHtml(html)).filter(anchor => (anchor.attributes.href || "").startsWith("mailto:"));
   expect(mailLinks.length).toBeGreaterThan(0);
   for (const mailLink of mailLinks) {
      expect(mailLink.attributes.href).toBe(`mailto:${contact.email}`);
      expect(mailLink.text).toBe(contact.email);
   }
}

test.describe("sync script - contract on the real site", () => {
   test("tools/sync-pages.mjs exists", () => {
      expect(fs.existsSync(syncScriptPath)).toBe(true);
   });

   test("tools/sync-pages.mjs imports only node built-in modules", () => {
      const source = fs.readFileSync(syncScriptPath, "utf8");
      const importedModules = [...source.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']/g)].map(match => match[1]);
      expect(importedModules.length).toBeGreaterThan(0);
      expect(importedModules.filter(moduleName => !moduleName.startsWith("node:"))).toEqual([]);
      expect(source).not.toMatch(/\brequire\s*\(/);
   });

   test("--check exits 0 on the real site", () => {
      const result = runSyncScript(["--check"]);

      expect(result.status, result.output).toBe(0);
   });

   test("--check leaves every file of the real site untouched", () => {
      const before = snapshotDirectory(siteRoot);

      runSyncScript(["--check"]);

      expect(listChangedFiles(before, snapshotDirectory(siteRoot))).toEqual([]);
   });

   test("--check with --root pointing at the real site root also exits 0", () => {
      const result = runSyncScript(["--check", "--root", siteRoot]);

      expect(result.status, result.output).toBe(0);
   });
});

test.describe("sync script - another phone and email in a temporary copy", () => {
   const state = {};

   test.beforeAll(() => {
      state.copyRoot = createSiteCopy();
      setConfigValue(state.copyRoot, "phoneDisplay", changedContact.phoneDisplay);
      setConfigValue(state.copyRoot, "phoneLink", changedContact.phoneLink);
      setConfigValue(state.copyRoot, "email", changedContact.email);
      state.beforeCheck = snapshotDirectory(state.copyRoot);
      state.firstCheck = runSyncScript(["--check", "--root", state.copyRoot]);
      state.afterCheck = snapshotDirectory(state.copyRoot);
      state.firstSync = runSyncScript(["--root", state.copyRoot]);
      state.afterFirstSync = snapshotDirectory(state.copyRoot);
      state.checkAfterSync = runSyncScript(["--check", "--root", state.copyRoot]);
      state.secondSync = runSyncScript(["--root", state.copyRoot]);
      state.afterSecondSync = snapshotDirectory(state.copyRoot);
   });

   test.afterAll(() => {
      removeSiteCopy(state.copyRoot);
   });

   test("the temporary copy lives outside the site", () => {
      expect(path.relative(siteRoot, state.copyRoot).startsWith("..")).toBe(true);
   });

   test("--check exits 1 when the config phone and email differ from the pages", () => {
      expect(state.firstCheck.status, state.firstCheck.output).toBe(1);
   });

   test("--check prints the name of every page that differs", () => {
      for (const sitePage of sitePages) expect(state.firstCheck.output, sitePage.file).toContain(sitePage.file);
   });

   test("--check writes nothing", () => {
      expect(listChangedFiles(state.beforeCheck, state.afterCheck)).toEqual([]);
   });

   test("a sync run exits 0", () => {
      expect(state.firstSync.status, state.firstSync.output).toBe(0);
   });

   test("a sync run changes only the six pages, sitemap.xml and robots.txt", () => {
      const changedFiles = listChangedFiles(state.beforeCheck, state.afterFirstSync);

      expect(changedFiles.length).toBeGreaterThan(0);
      expect(changedFiles.filter(fileName => !syncedRootFileNames.includes(fileName))).toEqual([]);
   });

   for (const sitePage of sitePages) {
      test(`after a sync run the contact bar of ${sitePage.file} has the new phone and email as text and links`, () => {
         expectContactBar(state.afterFirstSync.get(sitePage.file).toString("utf8"), changedContact, sitePage.file);
      });

      test(`after a sync run ${sitePage.file} no longer contains the old phone or email`, () => {
         const html = state.afterFirstSync.get(sitePage.file).toString("utf8");
         for (const oldValue of [originalContact.phoneDisplay, originalContact.phoneLink, originalContact.email, originalContact.jsonLdTelephone, "508858483"]) {
            expect(html, `${sitePage.file} still has ${oldValue}`).not.toContain(oldValue);
         }
      });
   }

   test("after a sync run the contact page cards have the new phone and email", () => {
      expectContactPageCards(state.afterFirstSync.get("contact.html").toString("utf8"), changedContact);
   });

   test("after a sync run the privacy page email link has the new email", () => {
      expectPrivacyMailLink(state.afterFirstSync.get("privacy.html").toString("utf8"), changedContact);
   });

   test("after a sync run the privacy page phone link has the new phone as link and text", () => {
      expectPrivacyPhoneLink(state.afterFirstSync.get("privacy.html").toString("utf8"), changedContact);
   });

   test("after a sync run the home JSON-LD has the new email and the telephone derived from the new phone link", () => {
      const structuredData = readJsonLd(state.afterFirstSync.get("index.html").toString("utf8"));

      expect(structuredData.email).toBe(changedContact.email);
      expect(structuredData.telephone).toBe("+972-52-765-4321");
   });

   test("--check exits 0 right after a sync run", () => {
      expect(state.checkAfterSync.status, state.checkAfterSync.output).toBe(0);
   });

   test("a second sync run exits 0 and changes no byte in any file", () => {
      expect(state.secondSync.status, state.secondSync.output).toBe(0);
      expect(listChangedFiles(state.afterFirstSync, state.afterSecondSync)).toEqual([]);
   });
});

test.describe("sync script - repairs hand-edited files in a temporary copy", () => {
   const state = {};
   const editedFiles = ["services.html", "faq.html", "privacy.html", "contact.html", "sitemap.xml", "robots.txt"];

   test.beforeAll(() => {
      state.copyRoot = createSiteCopy();
      const edit = (fileName, transform) => {
         const filePath = path.join(state.copyRoot, fileName);
         const before = fs.readFileSync(filePath, "utf8");
         const after = transform(before);
         if (after === before) throw new Error(`the edit of ${fileName} changed nothing`);
         fs.writeFileSync(filePath, after);
      };
      edit("services.html", html => html.replace(/https:\/\/[^"\/\s]+\/services/, "https://stale.example.test/services"));
      edit("faq.html", html => html.replace(/<nav\b[\s\S]*?<\/nav>/, navigation => navigation.replace(/<a\b[^>]*href="contact\.html"[^>]*>[\s\S]*?<\/a>/, "")));
      edit("privacy.html", html => html.replace(/(<a\b[^>]*privacy-link[^>]*>)[^<]*/, "$1edited"));
      edit("contact.html", html => html.replace(/<link\b[^>]*layout\.css[^>]*>\s*/, ""));
      edit("sitemap.xml", xml => xml.replace(/<loc>[^<]*<\/loc>/, "<loc>https://stale.example.test/</loc>"));
      edit("robots.txt", text => text.replace(/Sitemap:.*/, "Sitemap: https://stale.example.test/sitemap.xml"));
      state.check = runSyncScript(["--check", "--root", state.copyRoot]);
      state.sync = runSyncScript(["--root", state.copyRoot]);
      state.afterSync = snapshotDirectory(state.copyRoot);
   });

   test.afterAll(() => {
      removeSiteCopy(state.copyRoot);
   });

   test("--check exits 1 and names exactly the edited files", () => {
      expect(state.check.status, state.check.output).toBe(1);
      for (const fileName of editedFiles) expect(state.check.output, fileName).toContain(fileName);
      expect(state.check.output).not.toContain("index.html");
      expect(state.check.output).not.toContain("404.html");
   });

   test("a sync run brings every edited file back to the shipped bytes", () => {
      expect(state.sync.status, state.sync.output).toBe(0);
      for (const fileName of editedFiles) {
         expect(state.afterSync.get(fileName).equals(fs.readFileSync(path.join(siteRoot, fileName))), fileName).toBe(true);
      }
   });
});

test.describe("sync script - site origin comes from js/site-config.js", () => {
   const state = {};
   const otherOrigin = "https://other-origin.example.test";

   test.beforeAll(() => {
      state.copyRoot = createSiteCopy();
      setConfigValue(state.copyRoot, "siteOrigin", otherOrigin);
      state.sync = runSyncScript(["--root", state.copyRoot]);
   });

   test.afterAll(() => {
      removeSiteCopy(state.copyRoot);
   });

   test("a sync run exits 0", () => {
      expect(state.sync.status, state.sync.output).toBe(0);
   });

   test("sitemap.xml and robots.txt use the configured origin", () => {
      const sitemap = readPage(state.copyRoot, "sitemap.xml");
      const locations = [...sitemap.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map(match => match[1]);
      expect(locations).toHaveLength(5);
      for (const location of locations) expect(new URL(location).origin).toBe(otherOrigin);
      expect(readPage(state.copyRoot, "robots.txt")).toContain(`Sitemap: ${otherOrigin}/sitemap.xml`);
   });

   for (const sitePage of sitePages.filter(candidate => candidate.key !== "notFound")) {
      test(`${sitePage.file} canonical and og:url use the configured origin`, () => {
         const html = readPage(state.copyRoot, sitePage.file);
         const canonical = readLink(html, "canonical");
         expect(new URL(canonical).origin).toBe(otherOrigin);
         expect(readMeta(html, "property", "og:url")).toBe(canonical);
      });
   }

   for (const sitePage of sitePages) {
      test(`${sitePage.file} og:image uses the configured origin`, () => {
         const imageUrl = readMeta(readPage(state.copyRoot, sitePage.file), "property", "og:image");
         expect(new URL(imageUrl).origin).toBe(otherOrigin);
      });
   }

   test("the home JSON-LD url uses the configured origin", () => {
      expect(readJsonLd(readPage(state.copyRoot, "index.html")).url).toBe(`${otherOrigin}/`);
   });
});

test.describe("pages match js/site-config.js", () => {
   const config = readSiteConfig(siteRoot);

   test("the config holds the approved contact details and origin", () => {
      expect(config.phoneDisplay).toBe(originalContact.phoneDisplay);
      expect(config.phoneLink).toBe(originalContact.phoneLink);
      expect(config.email).toBe(originalContact.email);
      expect(config.siteOrigin).toBe(expectedSiteOrigin);
   });

   for (const sitePage of sitePages) {
      test(`${sitePage.file} contact bar equals the phone and email in the config`, () => {
         expectContactBar(readPage(siteRoot, sitePage.file), config, sitePage.file);
      });

      test(`${sitePage.file} has no tel or mailto link that differs from the config`, () => {
         const contactLinks = readAnchors(readPage(siteRoot, sitePage.file)).map(anchor => anchor.attributes.href || "").filter(href => /^(tel|mailto):/.test(href));
         expect(contactLinks.length).toBeGreaterThan(0);
         for (const href of contactLinks) expect([`tel:${config.phoneLink}`, `mailto:${config.email}`]).toContain(href);
      });
   }

   test("contact.html cards equal the phone and email in the config", () => {
      expectContactPageCards(readPage(siteRoot, "contact.html"), config);
   });

   test("privacy.html email link equals the email in the config", () => {
      expectPrivacyMailLink(readPage(siteRoot, "privacy.html"), config);
   });

   test("privacy.html phone link equals the phone in the config", () => {
      expectPrivacyPhoneLink(readPage(siteRoot, "privacy.html"), config);
   });

   test("the contact form points at Web3Forms with an access key", () => {
      expect(config.contactForm.destination).toBe("email");
      expect(config.contactForm.emailEndpointUrl).toBe("https://api.web3forms.com/submit");
      expect(config.contactForm.emailAccessKey).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
   });

   test("the home JSON-LD telephone derives from the phone link and the email equals the config", () => {
      const structuredData = readJsonLd(readPage(siteRoot, "index.html"));

      expect(structuredData.telephone).toBe(formatJsonLdTelephone(config.phoneLink));
      expect(structuredData.email).toBe(config.email);
   });

   test("the home JSON-LD url equals the site origin in the config", () => {
      expect(readJsonLd(readPage(siteRoot, "index.html")).url).toBe(`${config.siteOrigin}/`);
   });
});

test.describe("sync script - the privacy window script, its trigger and the icons are generated", () => {
   const state = {};
   const editedFiles = ["index.html", "services.html", "faq.html", "404.html"];

   test.beforeAll(() => {
      state.copyRoot = createSiteCopy();
      const edit = (fileName, transform) => {
         const filePath = path.join(state.copyRoot, fileName);
         const before = fs.readFileSync(filePath, "utf8");
         const after = transform(before);
         if (after === before) throw new Error(`the edit of ${fileName} changed nothing`);
         fs.writeFileSync(filePath, after);
      };
      edit("index.html", html => html.replace(/\s+data-open-privacy(?:="[^"]*")?/, ""));
      edit("services.html", html => html.replace(/<link\b[^>]*favicon\.svg[^>]*>\s*/, ""));
      edit("faq.html", html => html.replace(/<script\b[^>]*privacy-dialog\.js[^>]*><\/script>\s*/, ""));
      edit("404.html", html => html.replace(/<link\b[^>]*apple-touch-icon[^>]*>\s*/, ""));
      state.check = runSyncScript(["--check", "--root", state.copyRoot]);
      state.sync = runSyncScript(["--root", state.copyRoot]);
      state.afterSync = snapshotDirectory(state.copyRoot);
   });

   test.afterAll(() => {
      removeSiteCopy(state.copyRoot);
   });

   test("--check exits 1 and names exactly the four edited pages", () => {
      expect(state.check.status, state.check.output).toBe(1);
      for (const fileName of editedFiles) expect(state.check.output, fileName).toContain(fileName);
      expect(state.check.output).not.toContain("contact.html");
      expect(state.check.output).not.toContain("privacy.html");
   });

   test("a sync run brings the four pages back to the shipped bytes", () => {
      expect(state.sync.status, state.sync.output).toBe(0);
      for (const fileName of editedFiles) {
         expect(state.afterSync.get(fileName).equals(fs.readFileSync(path.join(siteRoot, fileName))), fileName).toBe(true);
      }
   });
});

test.describe("tools/site-pages.json - the privacy window script", () => {
   const siteData = JSON.parse(fs.readFileSync(path.join(siteRoot, "tools", "site-pages.json"), "utf8"));

   test("lists privacy-dialog.js directly after accessibility-statement.js in the scripts for every page", () => {
      const statementIndex = siteData.scripts.indexOf("accessibility-statement.js");

      expect(statementIndex).toBeGreaterThanOrEqual(0);
      expect(siteData.scripts[statementIndex + 1]).toBe("privacy-dialog.js");
   });

   test("does not list privacy-dialog.js as a blocking script or as a script of single pages", () => {
      expect(siteData.blockingScripts).not.toContain("privacy-dialog.js");
      for (const page of siteData.pages) expect(page.pageScripts, page.file).not.toContain("privacy-dialog.js");
   });
});
