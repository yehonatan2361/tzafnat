import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { siteRoot, sitePages } from "./constants.js";

export const syncScriptPath = process.env.SYNC_SCRIPT_PATH || path.join(siteRoot, "tools", "sync-pages.mjs");
export const syncedRootFileNames = [...sitePages.map(sitePage => sitePage.file), "sitemap.xml", "robots.txt"];

export function runSyncScript(args, { cwd = siteRoot } = {}) {
   if (!fs.existsSync(syncScriptPath)) return { status: -1, output: `missing script ${syncScriptPath}` };
   const result = spawnSync(process.execPath, [syncScriptPath, ...args], { cwd, encoding: "utf8", timeout: 30000 });
   return { status: result.status, output: `${result.stdout || ""}\n${result.stderr || ""}` };
}

export function readSiteConfig(rootDirectory) {
   const source = fs.readFileSync(path.join(rootDirectory, "js", "site-config.js"), "utf8");
   return vm.runInNewContext(`${source}\n;siteConfig`);
}

export function createSiteCopy() {
   const copyRoot = fs.mkdtempSync(path.join(os.tmpdir(), "tzafnat-sync-copy-"));
   const relativeToSite = path.relative(siteRoot, copyRoot);
   if (!relativeToSite.startsWith("..") && !path.isAbsolute(relativeToSite)) {
      throw new Error(`the copy must live outside the site, got ${copyRoot}`);
   }
   for (const fileName of fs.readdirSync(siteRoot)) {
      const sourcePath = path.join(siteRoot, fileName);
      const isRootFile = fs.statSync(sourcePath).isFile() && /\.(html|xml|txt)$/i.test(fileName);
      if (isRootFile) fs.copyFileSync(sourcePath, path.join(copyRoot, fileName));
   }
   for (const directoryName of ["js", "css", "tools"]) {
      const sourcePath = path.join(siteRoot, directoryName);
      if (fs.existsSync(sourcePath)) copyDirectory(sourcePath, path.join(copyRoot, directoryName));
   }
   return copyRoot;
}

function copyDirectory(sourceDirectory, targetDirectory) {
   fs.mkdirSync(targetDirectory, { recursive: true });
   for (const entry of fs.readdirSync(sourceDirectory, { withFileTypes: true })) {
      const sourcePath = path.join(sourceDirectory, entry.name);
      const targetPath = path.join(targetDirectory, entry.name);
      if (entry.isDirectory()) copyDirectory(sourcePath, targetPath);
      else fs.copyFileSync(sourcePath, targetPath);
   }
}

export function removeSiteCopy(copyRoot) {
   if (copyRoot && path.basename(copyRoot).startsWith("tzafnat-sync-copy-")) fs.rmSync(copyRoot, { recursive: true, force: true });
}

const unpublishedDirectoryNames = [".claude", ".git"];

export function snapshotDirectory(rootDirectory) {
   const snapshot = new Map();
   const walk = directory => {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
         const entryPath = path.join(directory, entry.name);
         if (unpublishedDirectoryNames.includes(entry.name)) continue;
         if (entry.isDirectory()) walk(entryPath);
         else snapshot.set(path.relative(rootDirectory, entryPath).split(path.sep).join("/"), fs.readFileSync(entryPath));
      }
   };
   walk(rootDirectory);
   return snapshot;
}

export function listChangedFiles(before, after) {
   const names = new Set([...before.keys(), ...after.keys()]);
   return [...names].filter(name => !before.has(name) || !after.has(name) || !before.get(name).equals(after.get(name))).sort();
}

export function setConfigValue(rootDirectory, propertyName, newValue) {
   const configPath = path.join(rootDirectory, "js", "site-config.js");
   const source = fs.readFileSync(configPath, "utf8");
   const pattern = new RegExp(`(${propertyName}\\s*:\\s*)"[^"]*"`);
   if (!pattern.test(source)) throw new Error(`site-config.js has no string property ${propertyName}`);
   fs.writeFileSync(configPath, source.replace(pattern, (_, prefix) => `${prefix}"${newValue}"`));
}

export function readPage(rootDirectory, fileName) {
   return fs.readFileSync(path.join(rootDirectory, fileName), "utf8");
}

export function readAnchors(html) {
   return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(match => ({
      attributes: Object.fromEntries([...match[1].matchAll(/([\w-]+)\s*=\s*"([^"]*)"/g)].map(attribute => [attribute[1], attribute[2]])),
      text: match[2].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
   }));
}

export function readMainHtml(html) {
   const match = html.match(/<main\b[\s\S]*?<\/main>/i);
   return match ? match[0] : "";
}

export function readJsonLd(html) {
   const match = html.match(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/i);
   return match ? JSON.parse(match[1]) : null;
}

export function formatJsonLdTelephone(phoneLink) {
   const digits = phoneLink.replace(/\D/g, "");
   const nationalNumber = digits.slice(3);
   return `+${digits.slice(0, 3)}-${nationalNumber.slice(0, 2)}-${nationalNumber.slice(2, 5)}-${nationalNumber.slice(5)}`;
}

export function readContactBarAnchors(html) {
   const footer = html.match(/<footer\b[^>]*class="[^"]*\bsite-footer\b[\s\S]*?<\/footer>/i);
   return readAnchors(footer ? footer[0] : "");
}
