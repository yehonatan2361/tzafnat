import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { test, expect } from "@playwright/test";
import { sitePages, siteRoot } from "../../support/constants.js";

const vnuJarPath = createRequire(import.meta.url)("vnu-jar");

function runNuChecker(htmlContent) {
   return new Promise((resolve, reject) => {
      const checker = spawn("java", ["-jar", vnuJarPath, "--format", "json", "--stdout", "-"]);
      let output = "";
      checker.stdout.on("data", chunk => { output += chunk; });
      checker.stderr.on("data", chunk => { output += chunk; });
      checker.on("error", reject);
      checker.on("close", () => {
         try {
            resolve(JSON.parse(output).messages);
         } catch {
            reject(new Error(`validator output was not JSON: ${output.slice(0, 500)}`));
         }
      });
      checker.stdin.end(htmlContent);
   });
}

test.describe("requirement 1 - W3C Nu HTML checker", () => {
   for (const sitePage of sitePages) {
      test(`${sitePage.file} has zero validator errors`, async () => {
         const htmlContent = await fs.readFile(path.join(siteRoot, sitePage.file));
         const messages = await runNuChecker(htmlContent);
         const errors = messages
            .filter(message => message.type === "error")
            .map(message => `line ${message.lastLine}: ${message.message}`);
         expect(errors).toEqual([]);
      });
   }
});
