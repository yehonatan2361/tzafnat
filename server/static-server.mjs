import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";

const mimeTypes = {
   ".html": "text/html; charset=utf-8",
   ".css": "text/css; charset=utf-8",
   ".js": "text/javascript; charset=utf-8",
   ".mjs": "text/javascript; charset=utf-8",
   ".json": "application/json; charset=utf-8",
   ".webmanifest": "application/manifest+json; charset=utf-8",
   ".txt": "text/plain; charset=utf-8",
   ".xml": "application/xml; charset=utf-8",
   ".md": "text/markdown; charset=utf-8",
   ".svg": "image/svg+xml",
   ".png": "image/png",
   ".jpg": "image/jpeg",
   ".jpeg": "image/jpeg",
   ".webp": "image/webp",
   ".gif": "image/gif",
   ".avif": "image/avif",
   ".ico": "image/x-icon",
   ".woff": "font/woff",
   ".woff2": "font/woff2",
   ".ttf": "font/ttf",
   ".otf": "font/otf"
};

const forbiddenPrefixes = ["/.claude", "/.git", "/node_modules"];
const blankedPaths = (process.env.SITE_TEST_BLANK_PATHS || "").split(",").map(item => item.trim()).filter(Boolean);

async function readFileIfExists(filePath) {
   try {
      const fileStat = await fs.stat(filePath);
      return fileStat.isFile() ? await fs.readFile(filePath) : null;
   } catch {
      return null;
   }
}

function resolveInsideRoot(rootDirectory, requestPath) {
   const candidate = path.resolve(rootDirectory, `.${requestPath}`);
   const isInside = candidate === rootDirectory || candidate.startsWith(rootDirectory + path.sep);
   return isInside ? candidate : null;
}

async function findFile(rootDirectory, requestPath) {
   if (forbiddenPrefixes.some(prefix => requestPath === prefix || requestPath.startsWith(`${prefix}/`))) return null;
   const normalizedPath = requestPath === "/" ? "/index.html" : requestPath;
   const exactPath = resolveInsideRoot(rootDirectory, normalizedPath);
   if (!exactPath) return null;
   const exactContent = await readFileIfExists(exactPath);
   if (exactContent) return { filePath: exactPath, content: exactContent };
   if (path.extname(normalizedPath) === "" && !normalizedPath.endsWith("/")) {
      const prettyPath = resolveInsideRoot(rootDirectory, `${normalizedPath}.html`);
      const prettyContent = prettyPath ? await readFileIfExists(prettyPath) : null;
      if (prettyContent) return { filePath: prettyPath, content: prettyContent };
   }
   return null;
}

export function createSiteServer(rootDirectory) {
   return http.createServer(async (request, response) => {
      const requestUrl = new URL(request.url, "http://localhost");
      let requestPath;
      try {
         requestPath = decodeURIComponent(requestUrl.pathname);
      } catch {
         response.writeHead(400);
         response.end("bad request");
         return;
      }
      if (requestPath === "/__health") {
         response.writeHead(200, { "content-type": "text/plain" });
         response.end("ok");
         return;
      }
      const isHeadRequest = request.method === "HEAD";
      const found = await findFile(rootDirectory, requestPath);
      if (found && blankedPaths.includes(requestPath)) found.content = Buffer.alloc(0);
      if (found) {
         const contentType = mimeTypes[path.extname(found.filePath).toLowerCase()] || "application/octet-stream";
         response.writeHead(200, { "content-type": contentType, "cache-control": "no-store", "content-length": found.content.length });
         response.end(isHeadRequest ? undefined : found.content);
         return;
      }
      const notFoundPage = await readFileIfExists(path.join(rootDirectory, "404.html"));
      if (notFoundPage) {
         response.writeHead(404, { "content-type": mimeTypes[".html"], "cache-control": "no-store", "content-length": notFoundPage.length });
         response.end(isHeadRequest ? undefined : notFoundPage);
         return;
      }
      response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      response.end("not found");
   });
}
