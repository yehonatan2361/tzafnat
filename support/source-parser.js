const namedEntities = { "&amp;": "&", "&quot;": "\"", "&lt;": "<", "&gt;": ">", "&#39;": "'", "&apos;": "'", "&nbsp;": "\u00A0" };

export function decodeEntities(text) {
   return text
      .replace(/&(amp|quot|lt|gt|apos|nbsp|#39);/g, entity => namedEntities[entity])
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number(decimal)));
}

export function parseAttributes(attributeText) {
   const attributes = {};
   const pattern = /([^\s=\/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
   for (const match of attributeText.matchAll(pattern)) {
      attributes[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
   }
   return attributes;
}

export function stripScriptsAndStyles(html) {
   return html.replace(/<script\b[\s\S]*?<\/script>/gi, "<script></script>").replace(/<style\b[\s\S]*?<\/style>/gi, "<style></style>");
}

export function findTags(html, tagName) {
   const pattern = new RegExp(`<${tagName}\\b([^>]*)>`, "gi");
   return [...html.matchAll(pattern)].map(match => parseAttributes(match[1]));
}

export function findScripts(html) {
   return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map(match => ({
      attributes: parseAttributes(match[1]),
      content: match[2]
   }));
}

export function readTitle(html) {
   const match = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
   return match ? decodeEntities(match[1]).replace(/\s+/g, " ").trim() : null;
}

export function readMeta(html, attributeName, attributeValue) {
   const tag = findTags(html, "meta").find(attributes => attributes[attributeName] === attributeValue);
   return tag ? tag.content : null;
}

export function readLink(html, relation) {
   const tag = findTags(html, "link").find(attributes => (attributes.rel || "").toLowerCase().split(/\s+/).includes(relation));
   return tag ? tag.href : null;
}

export function readHtmlAttributes(html) {
   const match = html.match(/<html\b([^>]*)>/i);
   return match ? parseAttributes(match[1]) : {};
}

export function readBodyAttributes(html) {
   const match = html.match(/<body\b([^>]*)>/i);
   return match ? parseAttributes(match[1]) : {};
}

export function countTags(html, tagName) {
   return findTags(stripScriptsAndStyles(html), tagName).length;
}

export function extractSiteHeader(html) {
   const match = html.match(/<header\b[^>]*class="[^"]*\bsite-header\b[^"]*"[\s\S]*?<\/header>/i) || html.match(/<header\b[\s\S]*?<\/header>/i);
   return match ? match[0] : null;
}

export function extractSiteFooter(html) {
   const match = html.match(/<footer\b[^>]*class="[^"]*\bsite-footer\b[^"]*"[\s\S]*?<\/footer>/i);
   return match ? match[0] : null;
}

export function normalizeMarkupForComparison(markup, { stripRootSlash = false } = {}) {
   let normalized = markup
      .replace(/\s+aria-current\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/\s+aria-current(?=[\s>])/gi, "")
      .replace(/\s+/g, " ")
      .replace(/>\s+</g, "><")
      .trim();
   if (stripRootSlash) {
      normalized = normalized.replace(/\b(href|src|srcset|action)="(?:\.\/|\/)(?!\/)/gi, "$1=\"");
   }
   return normalized;
}

export function collectReferences(html) {
   const references = [];
   const add = (tag, attribute, value) => {
      if (value) references.push({ tag, attribute, value: value.trim() });
   };
   for (const attributes of findTags(html, "a")) add("a", "href", attributes.href);
   for (const attributes of findTags(html, "link")) add("link", "href", attributes.href);
   for (const attributes of findTags(html, "script")) add("script", "src", attributes.src);
   for (const attributes of findTags(html, "img")) {
      add("img", "src", attributes.src);
      for (const candidate of (attributes.srcset || "").split(",")) add("img", "srcset", candidate.trim().split(/\s+/)[0]);
   }
   for (const attributes of findTags(html, "source")) {
      add("source", "src", attributes.src);
      for (const candidate of (attributes.srcset || "").split(",")) add("source", "srcset", candidate.trim().split(/\s+/)[0]);
   }
   for (const attributes of findTags(html, "iframe")) add("iframe", "src", attributes.src);
   return references;
}

export function collectIds(html) {
   const ids = new Set();
   for (const match of html.matchAll(/\s(?:id|name)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
      ids.add(match[1] ?? match[2] ?? match[3]);
   }
   return ids;
}

export function collectCssReferences(cssText) {
   const references = [];
   for (const match of cssText.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)/gi)) {
      references.push(match[1] ?? match[2] ?? match[3]);
   }
   for (const match of cssText.matchAll(/@import\s+(?:url\()?\s*["']([^"']+)["']/gi)) references.push(match[1]);
   return references.filter(reference => reference && !reference.startsWith("data:") && !reference.startsWith("#"));
}
