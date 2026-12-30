import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { siteRoot } from "./constants.js";

export const blueprintPath = path.join(siteRoot, "render.yaml");
const copyPrefix = "tzafnat-render-build-";
const copyExcludedNames = [".claude", ".git", "node_modules", "dist"];

function parseScalar(rawValue) {
   const value = rawValue.trim();
   const isQuoted = value.length >= 2 && ["\"", "'"].includes(value[0]) && value.at(-1) === value[0];
   return isQuoted ? value.slice(1, -1) : value;
}

export function parseBlueprintYaml(text) {
   const entries = text
      .split(/\r?\n/)
      .filter(line => line.trim() !== "" && !line.trim().startsWith("#"))
      .map(line => ({ indent: line.search(/\S/), text: line.trim() }));

   function parseBlock(startIndex, blockIndent) {
      const isList = entries[startIndex].text.startsWith("- ") || entries[startIndex].text === "-";
      return isList ? parseList(startIndex, blockIndent) : parseMap(startIndex, blockIndent);
   }

   function parseList(startIndex, blockIndent) {
      const items = [];
      let index = startIndex;
      while (index < entries.length && entries[index].indent === blockIndent && (entries[index].text.startsWith("- ") || entries[index].text === "-")) {
         const afterDash = entries[index].text.slice(1);
         const leadingSpaces = afterDash.length - afterDash.trimStart().length;
         entries[index] = { indent: blockIndent + 1 + leadingSpaces, text: afterDash.trim() };
         const parsed = parseBlock(index, entries[index].indent);
         items.push(parsed.value);
         index = parsed.nextIndex;
      }
      return { value: items, nextIndex: index };
   }

   function parseMap(startIndex, blockIndent) {
      const map = {};
      let index = startIndex;
      while (index < entries.length && entries[index].indent === blockIndent && !entries[index].text.startsWith("- ")) {
         const match = entries[index].text.match(/^([^:]+):(?:\s+(.*))?$/);
         if (!match) throw new Error(`unreadable line in render.yaml: ${entries[index].text}`);
         const key = match[1].trim();
         const rest = (match[2] || "").trim();
         if (rest !== "") {
            map[key] = parseScalar(rest);
            index += 1;
            continue;
         }
         const next = entries[index + 1];
         const hasNestedBlock = next && (next.indent > blockIndent || (next.indent === blockIndent && next.text.startsWith("- ")));
         if (!hasNestedBlock) {
            map[key] = "";
            index += 1;
            continue;
         }
         const parsed = parseBlock(index + 1, next.indent);
         map[key] = parsed.value;
         index = parsed.nextIndex;
      }
      return { value: map, nextIndex: index };
   }

   if (entries.length === 0) return {};
   return parseBlock(0, entries[0].indent).value;
}

export function readBlueprint() {
   return parseBlueprintYaml(fs.readFileSync(blueprintPath, "utf8"));
}

function copyTree(sourceDirectory, targetDirectory, shouldCopy) {
   fs.mkdirSync(targetDirectory, { recursive: true });
   for (const entry of fs.readdirSync(sourceDirectory, { withFileTypes: true })) {
      const sourcePath = path.join(sourceDirectory, entry.name);
      if (!shouldCopy(sourcePath)) continue;
      const targetPath = path.join(targetDirectory, entry.name);
      if (entry.isDirectory()) copyTree(sourcePath, targetPath, shouldCopy);
      else fs.copyFileSync(sourcePath, targetPath);
   }
}

export function createBuildCopy() {
   const copyRoot = fs.mkdtempSync(path.join(os.tmpdir(), copyPrefix));
   const relativeToSite = path.relative(siteRoot, copyRoot);
   if (!relativeToSite.startsWith("..") && !path.isAbsolute(relativeToSite)) {
      throw new Error(`the build copy must live outside the site, got ${copyRoot}`);
   }
   copyTree(siteRoot, copyRoot, sourcePath => !(path.dirname(sourcePath) === siteRoot && copyExcludedNames.includes(path.basename(sourcePath))));
   fs.writeFileSync(path.join(copyRoot, ".hidden-test-file"), "must not be published\n");
   fs.writeFileSync(path.join(copyRoot, ".env.example"), "EXAMPLE=1\n");
   fs.mkdirSync(path.join(copyRoot, ".claude"));
   fs.writeFileSync(path.join(copyRoot, ".claude", "note.txt"), "must not be published\n");
   return copyRoot;
}

export function removeBuildCopy(copyRoot) {
   if (copyRoot && path.basename(copyRoot).startsWith(copyPrefix)) fs.rmSync(copyRoot, { recursive: true, force: true });
}

export function runBuildCommand(buildCommand, workingDirectory) {
   const result = spawnSync("bash", ["-c", buildCommand], { cwd: workingDirectory, encoding: "utf8", timeout: 60000 });
   return { status: result.status, output: `${result.stdout || ""}\n${result.stderr || ""}`, error: result.error ? String(result.error) : "" };
}

export function listFilesRecursively(rootDirectory) {
   const found = [];
   const walk = directory => {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
         const entryPath = path.join(directory, entry.name);
         found.push(path.relative(rootDirectory, entryPath).split(path.sep).join("/"));
         if (entry.isDirectory()) walk(entryPath);
      }
   };
   walk(rootDirectory);
   return found;
}
