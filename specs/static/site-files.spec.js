import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { sitePages, serverOrigin, siteRoot, expectedSiteOrigin, forbiddenOldDomain } from "../../support/constants.js";
import { expectedAccessibilityScriptNames, expectedPageStylesheetNames, expectedRobotsLines } from "../../support/spec-data.js";
import { readImageSize } from "../../support/image-size.js";
import { collectCssReferences, collectReferences, findTags, readLink, readMeta } from "../../support/source-parser.js";

async function fetchText(request, route) {
   const response = await request.get(route);
   return { status: response.status(), text: response.ok() ? await response.text() : "", headers: response.headers() };
}

test.describe("requirement 1 - robots.txt", () => {
   test("matches spec 2.3 and points to the sitemap on the sitemap origin", async ({ request }) => {
      const robots = await fetchText(request, "/robots.txt");
      expect(robots.status).toBe(200);
      const lines = robots.text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      for (const expectedLine of expectedRobotsLines) expect(lines).toContain(expectedLine);
      const sitemapLine = lines.find(line => line.startsWith("Sitemap:"));
      expect(sitemapLine).toBeTruthy();
      const sitemap = await fetchText(request, "/sitemap.xml");
      const firstLocation = sitemap.text.match(/<loc>\s*([^<]+?)\s*<\/loc>/)[1];
      expect(sitemapLine.replace("Sitemap:", "").trim()).toBe(`${new URL(firstLocation).origin}/sitemap.xml`);
   });

   test("points to the sitemap on the site origin", async ({ request }) => {
      const robots = await fetchText(request, "/robots.txt");
      const lines = robots.text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      expect(lines).toContain(`Sitemap: ${expectedSiteOrigin}/sitemap.xml`);
   });

   test("does not disallow any path", async ({ request }) => {
      const robots = await fetchText(request, "/robots.txt");
      expect(robots.text).not.toMatch(/^\s*Disallow:\s*\S/im);
   });
});

test.describe("requirement 1 - sitemap.xml", () => {
   test("is well formed with the sitemap namespace and urlset root", async ({ request }) => {
      const sitemap = await fetchText(request, "/sitemap.xml");
      expect(sitemap.status).toBe(200);
      expect(sitemap.text).toMatch(/^\s*<\?xml version="1.0" encoding="UTF-8"\?>/);
      expect(sitemap.text).toContain("<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">");
      expect(sitemap.text.trim().endsWith("</urlset>")).toBe(true);
      expect((sitemap.text.match(/<url>/g) || []).length).toBe((sitemap.text.match(/<\/url>/g) || []).length);
   });
});

test.describe("requirement 1 - favicon and share image", () => {
   test("favicon.ico exists", async ({ request }) => {
      const response = await request.get("/favicon.ico");
      expect(response.status()).toBe(200);
      expect((await response.body()).length).toBeGreaterThan(100);
   });

   for (const sitePage of sitePages) {
      test(`${sitePage.file} favicon link resolves to an image`, async ({ request }) => {
         const html = (await fetchText(request, sitePage.route)).text;
         const href = readLink(html, "icon");
         expect(href).toBeTruthy();
         const response = await request.get(new URL(href, `${serverOrigin}${sitePage.route}`).href);
         expect(response.status()).toBe(200);
         expect(response.headers()["content-type"]).toMatch(/image\//);
      });
   }

   test("every og:image points at one existing 1200x630 raster image", async ({ request }) => {
      const imageUrls = new Set();
      for (const sitePage of sitePages) {
         const html = (await fetchText(request, sitePage.route)).text;
         imageUrls.add(readMeta(html, "property", "og:image"));
      }
      expect(imageUrls.size).toBeGreaterThan(0);
      for (const imageUrl of imageUrls) {
         expect(imageUrl).toBeTruthy();
         const localPath = new URL(imageUrl).pathname;
         const response = await request.get(localPath);
         expect(response.status(), `${localPath} exists`).toBe(200);
         expect(response.headers()["content-type"]).toMatch(/image\/(png|jpeg|webp)/);
         const size = readImageSize(await response.body());
         expect(size, `${localPath} is a decodable png, jpeg or webp`).not.toBeNull();
         expect({ width: size.width, height: size.height }).toEqual({ width: 1200, height: 630 });
      }
   });
});

test.describe("requirement 1 - internal links and assets resolve", () => {
   const isExternal = value => /^(https?:)?\/\//i.test(value) || /^(mailto|tel|javascript|data|sms|whatsapp):/i.test(value);

   async function collectLocalTargets(request, sitePage, baseUrl) {
      const html = (await fetchText(request, sitePage.route)).text;
      return collectReferences(html)
         .filter(reference => !isExternal(reference.value))
         .map(reference => ({ ...reference, resolved: new URL(reference.value, baseUrl) }));
   }

   for (const sitePage of sitePages) {
      test(`${sitePage.file} references only resolvable local addresses`, async ({ request }) => {
         const targets = await collectLocalTargets(request, sitePage, `${serverOrigin}${sitePage.route}`);
         const failures = [];
         for (const target of targets) {
            const resolvedUrl = new URL(target.resolved.href);
            const fragment = resolvedUrl.hash.slice(1);
            resolvedUrl.hash = "";
            const response = await request.get(resolvedUrl.href);
            if (response.status() !== 200) {
               failures.push(`${target.tag}[${target.attribute}] ${target.value} -> ${response.status()}`);
               continue;
            }
            if (fragment && target.tag === "a") {
               const targetHtml = await response.text();
               const escapedFragment = fragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
               const hasTarget = new RegExp(`\\s(?:id|name|data-service)=["']${escapedFragment}["']`).test(targetHtml);
               if (!hasTarget) failures.push(`${target.value} -> fragment #${fragment} missing`);
            }
         }
         expect(failures).toEqual([]);
      });
   }

   test("404.html references resolve when the page is served from a nested unknown address", async ({ request }) => {
      const nestedBase = `${serverOrigin}/a/b/c`;
      const targets = await collectLocalTargets(request, sitePages.find(sitePage => sitePage.key === "notFound"), nestedBase);
      const assetFailures = [];
      for (const target of targets.filter(reference => reference.tag !== "a")) {
         const response = await request.get(target.resolved.href);
         if (response.status() !== 200) assetFailures.push(`${target.tag} ${target.value} resolves to ${target.resolved.pathname} -> ${response.status()}`);
      }
      expect(assetFailures).toEqual([]);
   });

   test("404.html offers a working link back to the home page when served from a nested unknown address", async ({ request }) => {
      const nestedBase = `${serverOrigin}/a/b/c`;
      const targets = await collectLocalTargets(request, sitePages.find(sitePage => sitePage.key === "notFound"), nestedBase);
      const homeLinks = targets.filter(target => target.tag === "a" && ["/", "/index.html"].includes(target.resolved.pathname));
      expect(homeLinks.length).toBeGreaterThan(0);
      for (const homeLink of homeLinks) {
         const response = await request.get(homeLink.resolved.href);
         expect(response.status()).toBe(200);
      }
   });

   test("css files only reference existing files", async ({ request }) => {
      const stylesheetUrls = new Set();
      for (const sitePage of sitePages) {
         const html = (await fetchText(request, sitePage.route)).text;
         for (const attributes of findTags(html, "link")) {
            if ((attributes.rel || "").split(/\s+/).includes("stylesheet") && attributes.href && !/^(https?:)?\/\//.test(attributes.href)) {
               stylesheetUrls.add(new URL(attributes.href, `${serverOrigin}${sitePage.route}`).href);
            }
         }
      }
      expect(stylesheetUrls.size).toBeGreaterThan(0);
      const failures = [];
      for (const stylesheetUrl of stylesheetUrls) {
         const css = await fetchText(request, new URL(stylesheetUrl).pathname);
         for (const reference of collectCssReferences(css.text)) {
            if (/^(https?:)?\/\//.test(reference)) continue;
            const resolved = new URL(reference, stylesheetUrl);
            resolved.hash = "";
            resolved.search = "";
            const response = await request.get(resolved.href);
            if (response.status() !== 200) failures.push(`${new URL(stylesheetUrl).pathname}: ${reference} -> ${response.status()}`);
         }
      }
      expect(failures).toEqual([]);
   });

   test("every @font-face declares font-display swap", async ({ request }) => {
      const stylesheetUrls = new Set();
      for (const sitePage of sitePages) {
         const html = (await fetchText(request, sitePage.route)).text;
         for (const attributes of findTags(html, "link")) {
            if ((attributes.rel || "").split(/\s+/).includes("stylesheet") && attributes.href && !/^(https?:)?\/\//.test(attributes.href)) {
               stylesheetUrls.add(new URL(attributes.href, `${serverOrigin}${sitePage.route}`).pathname);
            }
         }
      }
      const fontFaceBlocks = [];
      for (const stylesheetPath of stylesheetUrls) {
         const css = await fetchText(request, stylesheetPath);
         fontFaceBlocks.push(...[...css.text.matchAll(/@font-face\s*\{[^}]*\}/g)].map(match => match[0]));
      }
      expect(fontFaceBlocks.length).toBeGreaterThan(0);
      const withoutSwap = fontFaceBlocks.filter(block => !/font-display\s*:\s*swap/.test(block));
      expect(withoutSwap).toEqual([]);
   });
});

test.describe("requirement 1 - static server contract for the 404 page", () => {
   test("an unknown nested address answers 404 with the not-found page", async ({ request }) => {
      const response = await request.get("/a/b/c");
      expect(response.status()).toBe(404);
      expect(await response.text()).toContain("data-page=\"not-found\"");
   });

   test("an extensionless services address serves the services page", async ({ request }) => {
      const response = await request.get("/services");
      expect(response.status()).toBe(200);
      expect(await response.text()).toContain("data-page=\"services\"");
   });
});

async function listShippedTextFiles() {
   const rootNames = (await fs.readdir(siteRoot, { withFileTypes: true }))
      .filter(entry => entry.isFile() && /\.(html|xml|txt)$/i.test(entry.name))
      .map(entry => entry.name);
   const scriptNames = (await fs.readdir(path.join(siteRoot, "js"))).filter(name => name.endsWith(".js")).map(name => `js/${name}`);
   const styleNames = (await fs.readdir(path.join(siteRoot, "css"))).filter(name => name.endsWith(".css")).map(name => `css/${name}`);
   return [...rootNames, ...scriptNames, ...styleNames];
}

test.describe("requirement 1 - the old placeholder domain is gone", () => {
   test(`no shipped html, xml, txt, js or css file contains ${forbiddenOldDomain}`, async () => {
      const fileNames = await listShippedTextFiles();
      expect(fileNames.length).toBeGreaterThan(10);
      const offendingFiles = [];
      for (const fileName of fileNames) {
         const content = await fs.readFile(path.join(siteRoot, fileName), "utf8");
         if (content.includes(forbiddenOldDomain)) offendingFiles.push(fileName);
      }
      expect(offendingFiles).toEqual([]);
   });
});

test.describe("requirement 1 - split script and style files", () => {
   for (const fileName of expectedAccessibilityScriptNames) {
      test(`js/${fileName} is served as javascript`, async ({ request }) => {
         const response = await request.get(`/js/${fileName}`);
         expect(response.status()).toBe(200);
         expect(response.headers()["content-type"]).toMatch(/javascript/);
         expect((await response.text()).trim().length).toBeGreaterThan(0);
      });
   }

   for (const fileName of new Set(["base.css", "layout.css", "hero.css", "accessibility.css", "studio-signature.css", ...Object.values(expectedPageStylesheetNames).flat()])) {
      test(`css/${fileName} is served as css`, async ({ request }) => {
         const response = await request.get(`/css/${fileName}`);
         expect(response.status()).toBe(200);
         expect(response.headers()["content-type"]).toMatch(/text\/css/);
         expect((await response.text()).trim().length).toBeGreaterThan(0);
      });
   }

   for (const removedPath of ["/js/accessibility.js", "/css/pages.css"]) {
      test(`${removedPath} no longer exists`, async ({ request }) => {
         expect((await request.get(removedPath)).status()).toBe(404);
      });
   }
});

const readSiteFile = relativePath => fs.readFile(path.join(siteRoot, relativePath), "utf8");
const binaryExtensions = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".woff", ".woff2", ".ttf", ".otf"];

test.describe("hosting - vercel.json", () => {
   test("serves every sitemap address from an existing page whose canonical address is the same", async () => {
      const configuration = JSON.parse(await readSiteFile("vercel.json"));
      const sitemap = await readSiteFile("sitemap.xml");
      const paths = [...sitemap.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map(match => new URL(match[1]).pathname).filter(pathname => pathname !== "/");
      expect(paths.length).toBeGreaterThan(0);

      for (const pathname of paths) {
         const rewrite = configuration.rewrites?.find(candidate => candidate.source === pathname);
         expect(rewrite, `rewrite for ${pathname}`).toBeTruthy();
         expect(rewrite.destination, `destination for ${pathname}`).toMatch(/\.html$/);
         const html = await readSiteFile(rewrite.destination.replace(/^\//, ""));
         expect(new URL(readLink(html, "canonical")).pathname, `canonical of ${rewrite.destination}`).toBe(pathname);
      }
   });

   test("turns trailing slashes off and does not use cleanUrls", async () => {
      const configuration = JSON.parse(await readSiteFile("vercel.json"));

      expect(configuration.trailingSlash).toBe(false);
      expect(configuration).not.toHaveProperty("cleanUrls");
   });
});

test.describe("line endings", () => {
   test(".gitattributes keeps every text file with LF endings", async () => {
      const rules = (await readSiteFile(".gitattributes")).split(/\r?\n/).map(line => line.trim());

      expect(rules).toContain("* text=auto eol=lf");
   });

   test("no tracked text file in the working tree holds a carriage return", async () => {
      const trackedFiles = execFileSync("git", ["ls-files", "-z"], { cwd: siteRoot, encoding: "utf8" }).split("\0").filter(Boolean);
      const textFiles = trackedFiles.filter(file => !binaryExtensions.includes(path.extname(file).toLowerCase()) && !path.basename(file).startsWith(".env"));
      expect(textFiles).toContain("index.html");
      const filesWithCarriageReturn = [];

      for (const file of textFiles) {
         const content = await fs.readFile(path.join(siteRoot, file));
         if (content.includes("\r")) filesWithCarriageReturn.push(file);
      }

      expect(filesWithCarriageReturn).toEqual([]);
   });
});
