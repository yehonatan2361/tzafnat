import { test, expect } from "@playwright/test";
import { sitePages, indexablePages, mainPages, serverOrigin, expectedSiteOrigin, forbiddenOldDomain } from "../../support/constants.js";
import {
   buildExpectedScriptPrefix,
   buildExpectedStructuredData,
   buildExpectedStylesheetHrefs,
   expectedAccessibilityScriptNames,
   expectedCanonicalPaths,
   expectedFormSubject,
   expectedIconLinks,
   expectedPrivacyScriptName,
   expectedSeoTexts
} from "../../support/spec-data.js";
import { readIcoSizes, readImageSize } from "../../support/image-size.js";
import {
   countTags,
   extractSiteFooter,
   extractSiteHeader,
   findScripts,
   findTags,
   normalizeMarkupForComparison,
   readBodyAttributes,
   readHtmlAttributes,
   readLink,
   readMeta,
   readTitle,
   stripScriptsAndStyles
} from "../../support/source-parser.js";
import { normalizeQuotes } from "../../support/page-helpers.js";

const sources = {};

test.beforeAll(async ({ playwright }) => {
   const request = await playwright.request.newContext({ baseURL: serverOrigin });
   for (const sitePage of sitePages) {
      const response = await request.get(sitePage.route);
      sources[sitePage.key] = response.ok() ? await response.text() : "";
   }
   const sitemapResponse = await request.get("/sitemap.xml");
   sources.sitemap = sitemapResponse.ok() ? await sitemapResponse.text() : "";
   await request.dispose();
});

function sitemapLocations() {
   return [...sources.sitemap.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map(match => match[1]);
}

test.describe("requirement 1 - document basics", () => {
   for (const sitePage of sitePages) {
      test(`${sitePage.file} declares lang he and dir rtl on the html element`, () => {
         const attributes = readHtmlAttributes(sources[sitePage.key]);
         expect(attributes.lang).toBe("he");
         expect(attributes.dir).toBe("rtl");
      });

      test(`${sitePage.file} body data-page is ${sitePage.dataPage}`, () => {
         expect(readBodyAttributes(sources[sitePage.key])["data-page"]).toBe(sitePage.dataPage);
      });

      test(`${sitePage.file} has no style attributes`, () => {
         const withoutScripts = stripScriptsAndStyles(sources[sitePage.key]);
         const elementsWithStyle = [...withoutScripts.matchAll(/<[a-z][^>]*\sstyle\s*=[^>]*>/gi)].map(match => match[0].slice(0, 120));
         expect(elementsWithStyle).toEqual([]);
      });

      test(`${sitePage.file} has no style elements`, () => {
         expect(/<style\b/i.test(sources[sitePage.key])).toBe(false);
      });

      test(`${sitePage.file} has no inline scripts except ld+json`, () => {
         const inlineScripts = findScripts(sources[sitePage.key])
            .filter(script => !script.attributes.src)
            .filter(script => script.attributes.type !== "application/ld+json");
         expect(inlineScripts.map(script => script.content.slice(0, 80))).toEqual([]);
      });

      test(`${sitePage.file} has no inline event handler attributes`, () => {
         const withoutScripts = stripScriptsAndStyles(sources[sitePage.key]);
         const handlers = [...withoutScripts.matchAll(/<[a-z][^>]*\s(on[a-z]+)\s*=/gi)].map(match => match[1]);
         expect(handlers).toEqual([]);
      });

      test(`${sitePage.file} has exactly one h1`, () => {
         expect(countTags(sources[sitePage.key], "h1")).toBe(1);
      });

      test(`${sitePage.file} has a title and a description`, () => {
         expect(readTitle(sources[sitePage.key])).toBeTruthy();
         expect(readMeta(sources[sitePage.key], "name", "description")).toBeTruthy();
      });

      test(`${sitePage.file} declares a favicon link`, () => {
         expect(readLink(sources[sitePage.key], "icon")).toBeTruthy();
      });

      test(`${sitePage.file} has a viewport meta tag and utf-8 charset`, () => {
         expect(readMeta(sources[sitePage.key], "name", "viewport")).toContain("width=device-width");
         expect(findTags(sources[sitePage.key], "meta").some(attributes => (attributes.charset || "").toLowerCase() === "utf-8")).toBe(true);
      });

      test(`${sitePage.file} gives every image an alt attribute and dimensions`, () => {
         const images = findTags(sources[sitePage.key], "img");
         const problems = images
            .filter(attributes => attributes.alt === undefined || !attributes.width || !attributes.height)
            .map(attributes => attributes.src);
         expect(problems).toEqual([]);
      });
   }
});

test.describe("requirement 1 - unique and exact titles and descriptions", () => {
   test("all six pages have different titles", () => {
      const titles = sitePages.map(sitePage => readTitle(sources[sitePage.key]));
      expect(new Set(titles).size).toBe(sitePages.length);
   });

   test("all six pages have different descriptions", () => {
      const descriptions = sitePages.map(sitePage => readMeta(sources[sitePage.key], "name", "description"));
      expect(new Set(descriptions).size).toBe(sitePages.length);
   });

   for (const sitePage of mainPages) {
      test(`${sitePage.file} title matches spec 2.5`, () => {
         expect(normalizeQuotes(readTitle(sources[sitePage.key]))).toBe(normalizeQuotes(expectedSeoTexts[sitePage.key].title));
      });

      test(`${sitePage.file} description matches spec 2.5`, () => {
         const description = readMeta(sources[sitePage.key], "name", "description");
         expect(normalizeQuotes(description)).toBe(normalizeQuotes(expectedSeoTexts[sitePage.key].description));
      });
   }
});

test.describe("requirement 1 - canonical, sitemap and open graph", () => {
   test("sitemap lists exactly the five indexable pages on one https origin", () => {
      const locations = sitemapLocations();
      expect(locations).toHaveLength(5);
      const origin = new URL(locations[0]).origin;
      expect(origin.startsWith("https://")).toBe(true);
      const expectedLocations = Object.values(expectedCanonicalPaths).map(pathname => `${origin}${pathname}`);
      expect([...locations].sort()).toEqual([...expectedLocations].sort());
   });

   for (const sitePage of indexablePages) {
      test(`${sitePage.file} canonical equals its sitemap location`, () => {
         const canonical = readLink(sources[sitePage.key], "canonical");
         expect(canonical).toBeTruthy();
         expect(sitemapLocations()).toContain(canonical);
         const origin = new URL(sitemapLocations()[0]).origin;
         expect(canonical).toBe(`${origin}${expectedCanonicalPaths[sitePage.key]}`);
      });

      test(`${sitePage.file} has exactly one canonical link`, () => {
         const canonicalLinks = findTags(sources[sitePage.key], "link").filter(attributes => (attributes.rel || "").split(/\s+/).includes("canonical"));
         expect(canonicalLinks).toHaveLength(1);
      });

      test(`${sitePage.file} og:url equals the canonical address`, () => {
         expect(readMeta(sources[sitePage.key], "property", "og:url")).toBe(readLink(sources[sitePage.key], "canonical"));
      });
   }

   test("404.html has no canonical link", () => {
      expect(readLink(sources.notFound, "canonical")).toBeNull();
   });

   for (const sitePage of sitePages) {
      test(`${sitePage.file} has og title, description and image`, () => {
         expect(readMeta(sources[sitePage.key], "property", "og:title")).toBeTruthy();
         expect(readMeta(sources[sitePage.key], "property", "og:description")).toBeTruthy();
         expect(readMeta(sources[sitePage.key], "property", "og:image")).toMatch(/^https?:\/\//);
      });
   }

   for (const sitePage of mainPages) {
      test(`${sitePage.file} og title and description match the page title and description`, () => {
         expect(readMeta(sources[sitePage.key], "property", "og:title")).toBe(readTitle(sources[sitePage.key]));
         expect(readMeta(sources[sitePage.key], "property", "og:description")).toBe(readMeta(sources[sitePage.key], "name", "description"));
      });
   }
});

test.describe("requirement 1 - structured data", () => {
   test("home page JSON-LD parses and equals spec 2.7", () => {
      const jsonLdScripts = findScripts(sources.home).filter(script => script.attributes.type === "application/ld+json");
      expect(jsonLdScripts).toHaveLength(1);
      const parsed = JSON.parse(jsonLdScripts[0].content);
      const origin = new URL(readLink(sources.home, "canonical")).origin;
      expect(parsed).toEqual(buildExpectedStructuredData(origin));
   });
});

test.describe("requirement 1 - shared header and footer", () => {
   const comparedPages = sitePages.filter(sitePage => sitePage.key !== "home");

   test("every page has a site header and a site footer", () => {
      for (const sitePage of sitePages) {
         expect(extractSiteHeader(sources[sitePage.key]), `${sitePage.file} header`).not.toBeNull();
         expect(extractSiteFooter(sources[sitePage.key]), `${sitePage.file} footer`).not.toBeNull();
      }
   });

   for (const sitePage of comparedPages) {
      const isNotFoundPage = sitePage.key === "notFound";
      const options = { stripRootSlash: isNotFoundPage };

      test(`${sitePage.file} header matches the home page header apart from aria-current${isNotFoundPage ? " and root-relative paths" : ""}`, () => {
         const homeHeader = normalizeMarkupForComparison(extractSiteHeader(sources.home), { stripRootSlash: isNotFoundPage });
         const pageHeader = normalizeMarkupForComparison(extractSiteHeader(sources[sitePage.key]), options);
         expect(pageHeader).toBe(homeHeader);
      });

      test(`${sitePage.file} footer matches the home page footer apart from aria-current${isNotFoundPage ? " and root-relative paths" : ""}`, () => {
         const homeFooter = normalizeMarkupForComparison(extractSiteFooter(sources.home), { stripRootSlash: isNotFoundPage });
         const pageFooter = normalizeMarkupForComparison(extractSiteFooter(sources[sitePage.key]), options);
         expect(pageFooter).toBe(homeFooter);
      });
   }

   test("footer carries the privacy link inside the legal links of the contact bar", () => {
      const footer = extractSiteFooter(sources.home);
      expect(footer).toMatch(/class="[^"]*\blegal-links\b/);
      expect(footer).toMatch(/class="[^"]*\bprivacy-link\b/);
      expect(footer).toMatch(/class="[^"]*\bcontact-bar\b/);
   });
});

test.describe("requirement 1 - map and fonts", () => {
   test("contact page embeds a lazy Google Maps iframe with a descriptive title", () => {
      const iframes = findTags(sources.contact, "iframe");
      expect(iframes).toHaveLength(1);
      expect(iframes[0].loading).toBe("lazy");
      expect(iframes[0].title.trim().length).toBeGreaterThan(5);
      expect(new URL(iframes[0].src).hostname).toMatch(/(^|\.)google\.com$/);
      expect(iframes[0].src).toContain("/maps");
   });
});

test.describe("requirement 1 - site origin is https://tzafnat-duchan.com", () => {
   test("sitemap lists the five indexable pages on the site origin", () => {
      const expectedLocations = Object.values(expectedCanonicalPaths).map(pathname => `${expectedSiteOrigin}${pathname}`);
      expect([...sitemapLocations()].sort()).toEqual([...expectedLocations].sort());
   });

   for (const sitePage of indexablePages) {
      test(`${sitePage.file} canonical and og:url are the site origin plus its path`, () => {
         const expectedAddress = `${expectedSiteOrigin}${expectedCanonicalPaths[sitePage.key]}`;
         expect(readLink(sources[sitePage.key], "canonical")).toBe(expectedAddress);
         expect(readMeta(sources[sitePage.key], "property", "og:url")).toBe(expectedAddress);
      });
   }

   for (const sitePage of sitePages) {
      test(`${sitePage.file} og:image is on the site origin`, () => {
         const imageUrl = readMeta(sources[sitePage.key], "property", "og:image");
         expect(new URL(imageUrl).origin).toBe(expectedSiteOrigin);
         expect(new URL(imageUrl).pathname).toMatch(/\.(png|jpe?g|webp)$/);
      });

      test(`${sitePage.file} never mentions ${forbiddenOldDomain}`, () => {
         expect(sources[sitePage.key]).not.toContain(forbiddenOldDomain);
      });
   }

   test("home page JSON-LD url is the site origin with a trailing slash", () => {
      const jsonLdScripts = findScripts(sources.home).filter(script => script.attributes.type === "application/ld+json");
      expect(JSON.parse(jsonLdScripts[0].content).url).toBe(`${expectedSiteOrigin}/`);
   });
});

test.describe("requirement 1 - accessibility scripts are split in three deferred files", () => {
   for (const sitePage of sitePages) {
      const prefix = buildExpectedScriptPrefix(sitePage.key);
      const externalScripts = () => findScripts(sources[sitePage.key]).filter(script => script.attributes.src);

      test(`${sitePage.file} loads the three accessibility scripts deferred, in order, right after nav.js`, () => {
         const sourcesInOrder = externalScripts().map(script => script.attributes.src);
         const navIndex = sourcesInOrder.indexOf(`${prefix}nav.js`);
         expect(navIndex).toBeGreaterThanOrEqual(0);
         expect(sourcesInOrder.slice(navIndex + 1, navIndex + 1 + expectedAccessibilityScriptNames.length))
            .toEqual(expectedAccessibilityScriptNames.map(fileName => `${prefix}${fileName}`));
         for (const fileName of expectedAccessibilityScriptNames) {
            const script = externalScripts().find(candidate => candidate.attributes.src === `${prefix}${fileName}`);
            expect(script.attributes.defer, `${fileName} is deferred`).toBeDefined();
         }
      });

      test(`${sitePage.file} loads only the scripts needed before first paint without defer, accessibility-settings.js before the accessibility scripts`, () => {
         const nonDeferred = externalScripts().filter(script => script.attributes.defer === undefined).map(script => script.attributes.src);
         const hasPageSwipe = !["privacy", "notFound"].includes(sitePage.key);
         expect(nonDeferred).toEqual([`${prefix}accessibility-settings.js`, ...(hasPageSwipe ? [`${prefix}page-swipe.js`] : [])]);
         const sourcesInOrder = externalScripts().map(script => script.attributes.src);
         expect(sourcesInOrder.indexOf(`${prefix}accessibility-settings.js`)).toBeLessThan(sourcesInOrder.indexOf(`${prefix}accessibility-markup.js`));
      });

      test(`${sitePage.file} no longer references js/accessibility.js`, () => {
         expect(sources[sitePage.key]).not.toMatch(/accessibility\.js/);
      });
   }
});

test.describe("requirement 1 - stylesheets are split per page", () => {
   for (const sitePage of sitePages) {
      test(`${sitePage.file} loads base, layout, hero, its own file and accessibility styles in that order`, () => {
         const stylesheetHrefs = findTags(sources[sitePage.key], "link")
            .filter(attributes => (attributes.rel || "").split(/\s+/).includes("stylesheet"))
            .map(attributes => attributes.href);
         expect(stylesheetHrefs).toEqual(buildExpectedStylesheetHrefs(sitePage.key));
      });

      test(`${sitePage.file} no longer references pages.css`, () => {
         expect(sources[sitePage.key]).not.toContain("pages.css");
      });
   }
});

test.describe("requirement 3 - the privacy window script and its triggers", () => {
   for (const sitePage of sitePages) {
      const prefix = buildExpectedScriptPrefix(sitePage.key);
      const externalScripts = () => findScripts(sources[sitePage.key]).filter(script => script.attributes.src);

      test(`${sitePage.file} loads ${expectedPrivacyScriptName} deferred, directly after accessibility-statement.js`, () => {
         const sourcesInOrder = externalScripts().map(script => script.attributes.src);
         const statementIndex = sourcesInOrder.indexOf(`${prefix}accessibility-statement.js`);
         expect(statementIndex).toBeGreaterThanOrEqual(0);
         expect(sourcesInOrder[statementIndex + 1]).toBe(`${prefix}${expectedPrivacyScriptName}`);
         const script = externalScripts().find(candidate => candidate.attributes.src === `${prefix}${expectedPrivacyScriptName}`);
         expect(script.attributes.defer, "is deferred").toBeDefined();
      });

      test(`${sitePage.file} loads ${expectedPrivacyScriptName} exactly once`, () => {
         const matching = externalScripts().filter(script => script.attributes.src.endsWith(expectedPrivacyScriptName));
         expect(matching).toHaveLength(1);
      });

      test(`${sitePage.file} marks the footer privacy link as a window trigger and keeps its address`, () => {
         const footer = extractSiteFooter(sources[sitePage.key]);
         const privacyLink = findTags(footer, "a").find(attributes => (attributes.class || "").split(/\s+/).includes("privacy-link"));
         expect(privacyLink).toBeDefined();
         expect(privacyLink["data-open-privacy"]).toBeDefined();
         expect(privacyLink.href).toBe(sitePage.key === "notFound" ? "/privacy.html" : "privacy.html");
      });
   }

   test("contact.html marks the consent link as a window trigger with a new-tab fallback", () => {
      const consentLabel = sources.contact.match(/<label\b[^>]*for="consent"[^>]*>[\s\S]*?<\/label>/)[0];
      const [consentLink] = findTags(consentLabel, "a");

      expect(consentLink["data-open-privacy"]).toBeDefined();
      expect(consentLink.href).toBe("privacy.html");
      expect(consentLink.target).toBe("_blank");
      expect(consentLink.rel.split(/\s+/)).toContain("noopener");
   });

   test("js/consent.js marks the cookie banner privacy link as a window trigger", async ({ request }) => {
      const consentSource = await (await request.get("/js/consent.js")).text();
      const bannerLink = consentSource.match(/<a\b[^>]*cookie-privacy-link[^>]*>/)[0];

      expect(bannerLink).toContain("data-open-privacy");
   });

   test(`js/${expectedPrivacyScriptName} is served as javascript`, async ({ request }) => {
      const response = await request.get(`/js/${expectedPrivacyScriptName}`);

      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toMatch(/javascript/);
      expect((await response.text()).trim().length).toBeGreaterThan(0);
   });

   test(`js/${expectedPrivacyScriptName} contains no comments`, async ({ request }) => {
      const source = await (await request.get(`/js/${expectedPrivacyScriptName}`)).text();
      const withoutStrings = source.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, "");

      expect(withoutStrings).not.toMatch(/\/\/|\/\*/);
   });
});

test.describe("requirement 4 - the privacy page source", () => {
   test("privacy.html holds no mark element and no placeholder text", () => {
      expect(sources.privacy).not.toMatch(/<mark\b/i);
      expect(sources.privacy).not.toContain("[להשלמה");
   });

   test("privacy.html keeps one hidden measurement button", () => {
      const buttons = findTags(sources.privacy, "button").filter(attributes => attributes["data-measurement-toggle"] !== undefined);

      expect(buttons).toHaveLength(1);
      expect(buttons[0].hidden).toBeDefined();
   });

   test("css/privacy.css no longer styles the mark element", async ({ request }) => {
      const css = await (await request.get("/css/privacy.css")).text();

      expect(css).not.toMatch(/\bmark\b/);
   });
});

test.describe("requirement 6 - icon links in every head", () => {
   for (const sitePage of sitePages) {
      const prefix = sitePage.key === "notFound" ? "/" : "";
      const linkTags = () => findTags(sources[sitePage.key], "link");
      const faviconIndex = () => linkTags().findIndex(attributes => attributes.href === `${prefix}favicon.ico`);

      test(`${sitePage.file} links the svg icon right after favicon.ico`, () => {
         const tags = linkTags();
         const svgIndex = tags.findIndex(attributes => attributes.rel === expectedIconLinks.svg.relation && attributes.href === `${prefix}images/${expectedIconLinks.svg.fileName}`);

         expect(faviconIndex()).toBeGreaterThanOrEqual(0);
         expect(svgIndex).toBe(faviconIndex() + 1);
         expect(tags[svgIndex].type).toBe(expectedIconLinks.svg.type);
      });

      test(`${sitePage.file} links the apple touch icon`, () => {
         const appleLinks = linkTags().filter(attributes => attributes.rel === expectedIconLinks.apple.relation);

         expect(appleLinks).toHaveLength(1);
         expect(appleLinks[0].href).toBe(`${prefix}images/${expectedIconLinks.apple.fileName}`);
      });

      test(`${sitePage.file} keeps the favicon.ico link and the share image`, () => {
         const icoLinks = linkTags().filter(attributes => attributes.href === `${prefix}favicon.ico`);

         expect(icoLinks).toHaveLength(1);
         expect(readMeta(sources[sitePage.key], "property", "og:image")).toMatch(/\/images\/og-image\.jpg$/);
      });
   }

   test("every page declares the favicon.ico link with sizes 32x32 and the file really holds that size", async ({ request }) => {
      const icoSizes = readIcoSizes(await (await request.get("/favicon.ico")).body());
      expect(icoSizes).not.toBeNull();

      for (const sitePage of sitePages) {
         const prefix = sitePage.key === "notFound" ? "/" : "";
         const icoLink = findTags(sources[sitePage.key], "link").find(attributes => attributes.href === `${prefix}favicon.ico`);
         expect(icoLink, sitePage.file).toBeDefined();
         expect(icoLink.sizes, sitePage.file).toBe("32x32");
         expect(icoSizes, sitePage.file).toContain("32x32");
      }
   });

   test("images/favicon.svg is a served svg image", async ({ request }) => {
      const response = await request.get("/images/favicon.svg");

      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toMatch(/image\/svg\+xml/);
      expect(await response.text()).toMatch(/<svg\b/);
   });

   test("images/apple-touch-icon.png is a served square png of at least 120 pixels", async ({ request }) => {
      const response = await request.get("/images/apple-touch-icon.png");

      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toMatch(/image\/png/);
      const size = readImageSize(await response.body());
      expect(size).not.toBeNull();
      expect(size.width).toBe(size.height);
      expect(size.width).toBeGreaterThanOrEqual(120);
   });
});

test.describe("requirement 7 - the contact form source", () => {
   const formInputs = () => findTags(sources.contact, "input");

   test("contact.html has the hidden subject input with the approved value", () => {
      const subjectInputs = formInputs().filter(attributes => attributes.name === "subject");

      expect(subjectInputs).toHaveLength(1);
      expect(subjectInputs[0].type).toBe("hidden");
      expect(subjectInputs[0].value).toBe(expectedFormSubject);
   });

   test("contact.html has the unchecked botcheck checkbox, hidden, outside the tab order, without an autocomplete attribute", () => {
      const botchecks = formInputs().filter(attributes => attributes.name === "botcheck");

      expect(botchecks).toHaveLength(1);
      expect(botchecks[0].type).toBe("checkbox");
      expect(botchecks[0].hidden).toBeDefined();
      expect(botchecks[0].tabindex).toBe("-1");
      expect(botchecks[0].autocomplete).toBeUndefined();
      expect(botchecks[0].checked).toBeUndefined();
   });
});
