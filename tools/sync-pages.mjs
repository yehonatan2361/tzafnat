import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const toolsDirectory = path.dirname(fileURLToPath(import.meta.url));
const phoneIconMarkup = `<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>`;
const whatsappIconMarkup = `<path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.890-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>`;
const mailIconMarkup = `<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 6-10 7L2 6"/>`;
const blockPatterns = {
   head: /<head>[\s\S]*?<\/head>/,
   header: /<header class="site-header">[\s\S]*?<\/header>/,
   footer: /<footer class="site-footer">[\s\S]*?<\/footer>/
};

function escapeHtml(text) {
   return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function formatJsonLdTelephone(phoneLink) {
   const digits = phoneLink.replace(/\D/g, "");
   const [, countryCode, areaCode, exchange, lineNumber] = digits.match(/^(\d{3})(\d{2})(\d{3})(\d*)$/);
   return `+${countryCode}-${areaCode}-${exchange}-${lineNumber}`;
}

function renderStructuredData(siteData, siteConfig) {
   return `<script type="application/ld+json">
{
   "@context": "https://schema.org",
   "@type": "AccountingService",
   "name": ${JSON.stringify(siteData.siteName)},
   "telephone": ${JSON.stringify(formatJsonLdTelephone(siteConfig.phoneLink))},
   "email": ${JSON.stringify(siteConfig.email)},
   "url": ${JSON.stringify(`${siteConfig.siteOrigin}/`)},
   "address": {
      "@type": "PostalAddress",
      "streetAddress": "אברהם שטרן 39",
      "addressLocality": "ירושלים",
      "addressCountry": "IL"
   },
   "openingHoursSpecification": [{
      "@type": "OpeningHoursSpecification",
      "dayOfWeek": ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"],
      "opens": "09:00",
      "closes": "17:00"
   }],
   "areaServed": "IL"
}
</script>`;
}

function renderHead(page, siteData, siteConfig) {
   const linkPrefix = page.hasRootRelativeLinks ? "/" : "";
   const title = escapeHtml(page.title);
   const description = escapeHtml(page.description);
   const canonicalUrl = page.canonicalPath === null ? null : `${siteConfig.siteOrigin}${page.canonicalPath}`;
   const scriptNames = [...siteData.scripts, ...page.pageScripts];
   const stylesheetNames = [...siteData.stylesheetsBeforePage, ...page.pageStylesheets, ...siteData.stylesheetsAfterPage];
   const lines = [
      `<head>`,
      `<meta charset="UTF-8">`,
      ...(page.googleSiteVerification ? [`<meta name="google-site-verification" content="${escapeHtml(page.googleSiteVerification)}">`] : []),
      `<meta name="viewport" content="width=device-width, initial-scale=1">`,
      `<title>${title}</title>`,
      `<meta name="description" content="${description}">`,
      ...(page.isNoindex ? [`<meta name="robots" content="noindex">`] : []),
      ...(canonicalUrl ? [`<link rel="canonical" href="${canonicalUrl}">`] : []),
      `<meta property="og:type" content="website">`,
      `<meta property="og:locale" content="he_IL">`,
      `<meta property="og:site_name" content="${escapeHtml(siteData.siteName)}">`,
      `<meta property="og:title" content="${title}">`,
      `<meta property="og:description" content="${description}">`,
      ...(canonicalUrl ? [`<meta property="og:url" content="${canonicalUrl}">`] : []),
      `<meta property="og:image" content="${siteConfig.siteOrigin}${siteData.ogImagePath}">`,
      `<meta property="og:image:width" content="1200">`,
      `<meta property="og:image:height" content="630">`,
      `<meta property="og:image:alt" content="${escapeHtml(siteData.ogImageAlt)}">`,
      `<meta name="twitter:card" content="summary_large_image">`,
      `<meta name="theme-color" content="#2479BE">`,
      `<link rel="icon" href="${linkPrefix}favicon.ico" sizes="32x32">`,
      `<link rel="icon" href="${linkPrefix}images/favicon.svg" type="image/svg+xml">`,
      `<link rel="apple-touch-icon" href="${linkPrefix}images/apple-touch-icon.png">`,
      ...stylesheetNames.map(name => `<link rel="stylesheet" href="${linkPrefix}css/${name}">`),
      ...scriptNames.map(name => `<script${siteData.blockingScripts.includes(name) ? "" : " defer"} src="${linkPrefix}js/${name}"></script>`),
      ...(page.hasStructuredData ? [renderStructuredData(siteData, siteConfig)] : []),
      `</head>`
   ];
   return lines.join("\n");
}

function renderHeader(page, siteData) {
   const linkPrefix = page.hasRootRelativeLinks ? "/" : "";
   const menuLinks = siteData.menu.map(entry => {
      const currentAttribute = entry.href === page.menuHref ? ` aria-current="page"` : "";
      return `      <a href="${linkPrefix}${entry.href}"${currentAttribute}>${escapeHtml(entry.label)}</a>`;
   });
   return [
      `<header class="site-header">`,
      `   <div class="header-inner">`,
      `      <a class="brand" href="${linkPrefix}index.html">`,
      `         <strong>${escapeHtml(siteData.siteName)}</strong>`,
      `         <span lang="en">Tzafnat Duchan</span>`,
      `      </a>`,
      `      <button class="menu-toggle" type="button" aria-label="תפריט" aria-expanded="false" aria-controls="site-menu">`,
      `         <span class="menu-toggle-lines"></span>`,
      `      </button>`,
      `   </div>`,
      `   <nav class="site-menu" id="site-menu" aria-label="ניווט ראשי" hidden>`,
      ...menuLinks,
      `   </nav>`,
      `</header>`
   ].join("\n");
}

function renderStudioCredit(siteData) {
   return [
      `         <li class="studio-item">`,
      `            <a class="studio-link" href="${escapeHtml(siteData.studioUrl)}" target="_blank" rel="noopener">`,
      `               <span>האתר נבנה ע״י</span>`,
      `               <bdi class="studio-name" dir="ltr">NEXA .STUDIO</bdi>`,
      `               <span class="studio-hidden">(נפתח בחלון חדש)</span>`,
      `            </a>`,
      `         </li>`
   ];
}

function renderFooter(page, siteData, siteConfig) {
   const linkPrefix = page.hasRootRelativeLinks ? "/" : "";
   const privacyCurrentAttribute = page.file === siteData.privacyFile ? ` aria-current="page"` : "";
   return [
      `<footer class="site-footer">`,
      `   <div class="contact-bar">`,
      `      <ul class="contact-links">`,
      `         <li>`,
      `            <a href="tel:${escapeHtml(siteConfig.phoneLink)}" data-track-event="phone_click" data-track-location="contact_bar">`,
      `               <svg viewBox="0 0 24 24" aria-hidden="true">${phoneIconMarkup}</svg>`,
      `               <bdi dir="ltr">${escapeHtml(siteConfig.phoneDisplay)}</bdi>`,
      `            </a>`,
      `         </li>`,
      `         <li>`,
      `            <a href="mailto:${escapeHtml(siteConfig.email)}" data-track-event="email_click" data-track-location="contact_bar">`,
      `               <svg viewBox="0 0 24 24" aria-hidden="true">${mailIconMarkup}</svg>`,
      `               <bdi dir="ltr">${escapeHtml(siteConfig.email)}</bdi>`,
      `            </a>`,
      `         </li>`,
      `      </ul>`,
      `      <ul class="legal-links">`,
      `         <li><button class="legal-link" type="button" data-open-statement>הצהרת נגישות</button></li>`,
      `         <li><a class="legal-link privacy-link" data-open-privacy href="${linkPrefix}${siteData.privacyFile}"${privacyCurrentAttribute}>מדיניות פרטיות</a></li>`,
      ...renderStudioCredit(siteData),
      `      </ul>`,
      `   </div>`,
      `   <a class="whatsapp-button" href="https://wa.me/${siteConfig.phoneLink.replace(/\D/g, "")}" target="_blank" rel="noopener" aria-label="שליחת הודעה בוואטסאפ" data-track-event="whatsapp_click" data-track-location="floating_button">`,
      `      <svg viewBox="0 0 24 24" aria-hidden="true">${whatsappIconMarkup}</svg>`,
      `   </a>`,
      `</footer>`
   ].join("\n");
}

function renderSitemap(siteData, siteConfig) {
   const urlLines = siteData.pages
      .filter(page => page.canonicalPath !== null)
      .map(page => `   <url><loc>${siteConfig.siteOrigin}${page.canonicalPath}</loc></url>`);
   return [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
      ...urlLines,
      `</urlset>`,
      ``
   ].join("\n");
}

function renderRobots(siteConfig) {
   return `User-agent: *\nAllow: /\nSitemap: ${siteConfig.siteOrigin}/sitemap.xml\n`;
}

function replaceBlock(html, blockName, block, fileName) {
   if (!blockPatterns[blockName].test(html)) throw new Error(`${fileName}: no ${blockName} block found`);
   return html.replace(blockPatterns[blockName], () => block);
}

function syncMainContactLinks(main, siteConfig) {
   return main
      .replace(/<a\b[^>]*href="tel:[^"]*"[^>]*>[\s\S]*?<\/a>/g, link => link
         .replace(/href="tel:[^"]*"/, () => `href="tel:${escapeHtml(siteConfig.phoneLink)}"`)
         .replace(/(<bdi dir="ltr">)[^<]*(<\/bdi>)/, (_, opening, closing) => `${opening}${escapeHtml(siteConfig.phoneDisplay)}${closing}`))
      .replace(/<a\b[^>]*href="mailto:[^"]*"[^>]*>[\s\S]*?<\/a>/g, link => link
         .replace(/href="mailto:[^"]*"/, () => `href="mailto:${escapeHtml(siteConfig.email)}"`)
         .replace(/(>\s*)[^<>\s@]+@[^<>\s]+(\s*<)/, (_, opening, closing) => `${opening}${escapeHtml(siteConfig.email)}${closing}`));
}

function renderPage(html, page, siteData, siteConfig) {
   const withBlocks = [
      ["head", renderHead(page, siteData, siteConfig)],
      ["header", renderHeader(page, siteData)],
      ["footer", renderFooter(page, siteData, siteConfig)]
   ].reduce((currentHtml, [blockName, block]) => replaceBlock(currentHtml, blockName, block, page.file), html);
   if (!/<main\b[\s\S]*?<\/main>/.test(withBlocks)) throw new Error(`${page.file}: no main block found`);
   return withBlocks.replace(/<main\b[\s\S]*?<\/main>/, main => syncMainContactLinks(main, siteConfig));
}

async function readOptionalFile(filePath) {
   try {
      return await readFile(filePath, "utf8");
   } catch (error) {
      if (error.code === "ENOENT") return null;
      throw error;
   }
}

async function readSiteConfig(rootDirectory) {
   const source = await readFile(path.join(rootDirectory, "js", "site-config.js"), "utf8");
   return vm.runInNewContext(`${source}\n;siteConfig`);
}

function parseArguments(argumentList) {
   const rootIndex = argumentList.indexOf("--root");
   return {
      isCheck: argumentList.includes("--check"),
      rootDirectory: rootIndex === -1 ? path.resolve(toolsDirectory, "..") : path.resolve(argumentList[rootIndex + 1])
   };
}

async function main() {
   const { isCheck, rootDirectory } = parseArguments(process.argv.slice(2));
   const siteConfig = await readSiteConfig(rootDirectory);
   const siteData = JSON.parse(await readFile(path.join(toolsDirectory, "site-pages.json"), "utf8"));
   const expectedFiles = new Map();
   for (const page of siteData.pages) {
      const html = await readFile(path.join(rootDirectory, page.file), "utf8");
      expectedFiles.set(page.file, renderPage(html, page, siteData, siteConfig));
   }
   expectedFiles.set("sitemap.xml", renderSitemap(siteData, siteConfig));
   expectedFiles.set("robots.txt", renderRobots(siteConfig));
   const differingFileNames = [];
   for (const [fileName, expectedContent] of expectedFiles) {
      const filePath = path.join(rootDirectory, fileName);
      if (expectedContent === await readOptionalFile(filePath)) continue;
      differingFileNames.push(fileName);
      if (!isCheck) await writeFile(filePath, expectedContent);
   }
   if (differingFileNames.length) console.log(differingFileNames.join("\n"));
   process.exitCode = isCheck && differingFileNames.length ? 1 : 0;
}

main().catch(error => {
   console.error(error.message);
   process.exitCode = 2;
});
