import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { siteRoot, sitePages } from "../../support/constants.js";
import { expectedRenderBlueprint } from "../../support/spec-data.js";
import { collectCssReferences, collectReferences, readMeta } from "../../support/source-parser.js";
import {
   blueprintPath,
   createBuildCopy,
   listFilesRecursively,
   parseBlueprintYaml,
   readBlueprint,
   removeBuildCopy,
   runBuildCommand
} from "../../support/render-blueprint.js";

const allowedDistTopLevelNames = [...sitePages.map(sitePage => sitePage.file), "css", "js", "fonts", "images", "favicon.ico", "robots.txt", "sitemap.xml"];
const forbiddenDistNames = ["tools", "README.md", "PROJECT_MAP.md", "render.yaml", ".claude", ".git", "node_modules"];

function isExternalReference(value) {
   return /^(https?:)?\/\//i.test(value) || /^(mailto|tel|javascript|data|sms|whatsapp):/i.test(value) || value.startsWith("#");
}

function toDistRelativePath(reference, baseDirectory) {
   const withoutQuery = reference.split("#")[0].split("?")[0];
   if (withoutQuery === "") return null;
   const resolved = withoutQuery.startsWith("/") ? withoutQuery.slice(1) : path.posix.join(baseDirectory, withoutQuery);
   return resolved === "" ? "index.html" : resolved;
}

test.describe("requirement 8 - render.yaml blueprint", () => {
   test("render.yaml exists in the project root", () => {
      expect(fs.existsSync(blueprintPath)).toBe(true);
   });

   test("describes exactly one service", () => {
      const blueprint = readBlueprint();

      expect(Array.isArray(blueprint.services)).toBe(true);
      expect(blueprint.services).toHaveLength(1);
   });

   test("is a static web site named tzafnat-tax-website", () => {
      const [service] = readBlueprint().services;

      expect(service.type).toBe("web");
      expect(service.runtime).toBe("static");
      expect(service.name).toBe(expectedRenderBlueprint.serviceName);
   });

   test("deploys from main on every commit", () => {
      const [service] = readBlueprint().services;

      expect(service.branch).toBe("main");
      expect(service.autoDeployTrigger).toBe("commit");
   });

   test("builds with the approved command and publishes the dist folder", () => {
      const [service] = readBlueprint().services;

      expect(service.buildCommand).toBe(expectedRenderBlueprint.buildCommand);
      expect(service.staticPublishPath).toBe(expectedRenderBlueprint.staticPublishPath);
   });

   test("rewrites exactly the four clean addresses to their html files", () => {
      const [service] = readBlueprint().services;

      const rewrites = service.routes.map(route => ({ type: route.type, source: route.source, destination: route.destination }));

      expect(rewrites.every(route => route.type === "rewrite")).toBe(true);
      expect(rewrites.map(({ source, destination }) => ({ source, destination }))).toEqual(expectedRenderBlueprint.rewrites);
   });

   test("has no catch-all rule", () => {
      const [service] = readBlueprint().services;

      const catchAllRoutes = service.routes.filter(route => /\*/.test(route.source) || route.source === "/" || route.source === "/*");

      expect(catchAllRoutes).toEqual([]);
   });

   test("the file is valid text without tabs", () => {
      const text = fs.readFileSync(blueprintPath, "utf8");

      expect(text).not.toContain("\t");
      expect(() => parseBlueprintYaml(text)).not.toThrow();
   });
});

test.describe("requirement 8 - the build command in a temporary copy", () => {
   const state = {};

   test.beforeAll(() => {
      const [service] = readBlueprint().services;
      state.copyRoot = createBuildCopy();
      state.build = runBuildCommand(service.buildCommand, state.copyRoot);
      state.distRoot = path.join(state.copyRoot, "dist");
      state.distEntries = fs.existsSync(state.distRoot) ? listFilesRecursively(state.distRoot) : [];
   });

   test.afterAll(() => {
      removeBuildCopy(state.copyRoot);
   });

   test("the temporary copy lives outside the site and holds files that must not be published", () => {
      expect(path.relative(siteRoot, state.copyRoot).startsWith("..")).toBe(true);
      expect(fs.existsSync(path.join(state.copyRoot, "tools"))).toBe(true);
      expect(fs.existsSync(path.join(state.copyRoot, "README.md"))).toBe(true);
      expect(fs.existsSync(path.join(state.copyRoot, ".hidden-test-file"))).toBe(true);
   });

   test("the command exits 0", () => {
      expect(state.build.error).toBe("");
      expect(state.build.status, state.build.output).toBe(0);
   });

   test("dist holds only the site files at its top level", () => {
      const topLevelNames = state.distEntries.filter(entry => !entry.includes("/"));

      expect(topLevelNames.filter(name => !allowedDistTopLevelNames.includes(name))).toEqual([]);
   });

   test("dist holds the six pages, robots.txt, sitemap.xml and favicon.ico", () => {
      for (const fileName of [...sitePages.map(sitePage => sitePage.file), "robots.txt", "sitemap.xml", "favicon.ico"]) {
         expect(state.distEntries, fileName).toContain(fileName);
      }
   });

   for (const directoryName of ["css", "js", "fonts", "images"]) {
      test(`dist holds every file of ${directoryName}`, () => {
         const sourceFiles = listFilesRecursively(path.join(siteRoot, directoryName)).map(entry => `${directoryName}/${entry}`);

         expect(sourceFiles.length).toBeGreaterThan(0);
         expect(sourceFiles.filter(entry => !state.distEntries.includes(entry))).toEqual([]);
      });
   }

   test("dist holds the new icon files", () => {
      expect(state.distEntries).toContain("images/favicon.svg");
      expect(state.distEntries).toContain("images/apple-touch-icon.png");
   });

   test("every local file referenced by a page exists in dist", () => {
      const missing = [];
      for (const sitePage of sitePages) {
         const html = fs.readFileSync(path.join(siteRoot, sitePage.file), "utf8");
         for (const reference of collectReferences(html)) {
            if (isExternalReference(reference.value)) continue;
            const distPath = toDistRelativePath(reference.value, "");
            if (distPath && !state.distEntries.includes(distPath)) missing.push(`${sitePage.file}: ${reference.value}`);
         }
      }

      expect(missing).toEqual([]);
   });

   test("every file referenced from a stylesheet exists in dist", () => {
      const missing = [];
      for (const entry of state.distEntries.filter(candidate => candidate.endsWith(".css"))) {
         const css = fs.readFileSync(path.join(state.distRoot, entry), "utf8");
         for (const reference of collectCssReferences(css)) {
            if (isExternalReference(reference)) continue;
            const distPath = toDistRelativePath(reference, path.posix.dirname(entry));
            const normalized = distPath ? path.posix.normalize(distPath) : null;
            if (normalized && !state.distEntries.includes(normalized)) missing.push(`${entry}: ${reference}`);
         }
      }

      expect(missing).toEqual([]);
   });

   test("the share image of every page exists in dist", () => {
      for (const sitePage of sitePages) {
         const html = fs.readFileSync(path.join(siteRoot, sitePage.file), "utf8");
         const imagePath = new URL(readMeta(html, "property", "og:image")).pathname.slice(1);

         expect(state.distEntries, `${sitePage.file} ${imagePath}`).toContain(imagePath);
      }
   });

   test("every address of the sitemap resolves to a file in dist, through the rewrites for the clean ones", () => {
      const sitemap = fs.readFileSync(path.join(siteRoot, "sitemap.xml"), "utf8");
      const locations = [...sitemap.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map(match => new URL(match[1]).pathname);
      const [service] = readBlueprint().services;
      const unresolved = locations.filter(locationPath => {
         if (locationPath === "/") return !state.distEntries.includes("index.html");
         const rewrite = service.routes.find(route => route.source === locationPath);
         return !rewrite || !state.distEntries.includes(rewrite.destination.slice(1));
      });

      expect(locations.length).toBeGreaterThan(0);
      expect(unresolved).toEqual([]);
   });

   test("dist holds none of tools, README.md, PROJECT_MAP.md, render.yaml or the editor folders", () => {
      const forbiddenEntries = state.distEntries.filter(entry => forbiddenDistNames.includes(entry.split("/")[0]));

      expect(forbiddenEntries).toEqual([]);
   });

   test("dist holds no dotfile or dot folder at any depth", () => {
      const dotEntries = state.distEntries.filter(entry => entry.split("/").some(name => name.startsWith(".")));

      expect(dotEntries).toEqual([]);
   });

   test("the published pages are byte for byte the source pages", () => {
      for (const sitePage of sitePages) {
         const published = fs.readFileSync(path.join(state.distRoot, sitePage.file));

         expect(published.equals(fs.readFileSync(path.join(siteRoot, sitePage.file))), sitePage.file).toBe(true);
      }
   });
});
