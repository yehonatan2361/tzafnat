import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { _android as android } from "@playwright/test";
import { serverOrigin, serverPort } from "./constants.js";

const chromePackage = "com.android.chrome";
const swipeMilliseconds = 220;
const calibrationAttempts = 12;
const calibrationPauseMilliseconds = 700;
const calibrationPage = `data:text/html,${encodeURIComponent(`<!DOCTYPE html>
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>
   addEventListener("touchstart", event => {
      const touch = event.touches[0];
      window.touchOffset = { x: touch.screenX - touch.clientX, y: touch.screenY - touch.clientY };
   });
</script>`)}`;

function findAdb() {
   const executable = process.platform === "win32" ? "adb.exe" : "adb";
   const sdkFolders = [
      process.env.ANDROID_HOME,
      process.env.ANDROID_SDK_ROOT,
      process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Android", "Sdk")
   ].filter(Boolean);
   return sdkFolders.map(folder => path.join(folder, "platform-tools", executable)).find(candidate => fs.existsSync(candidate)) ?? executable;
}

export async function connectPhone() {
   const devices = await android.devices();
   const wantedSerial = process.env.PHONE_SERIAL;
   const device = wantedSerial ? devices.find(candidate => candidate.serial() === wantedSerial) : devices[0];
   if (!device) throw new Error(`No Android phone is connected${wantedSerial ? ` as ${wantedSerial}` : ""}. Start the emulator first, see README.md.`);
   execFileSync(findAdb(), ["-s", device.serial(), "reverse", `tcp:${serverPort}`, `tcp:${serverPort}`]);
   return new Phone(device);
}

class Phone {
   constructor(device) {
      this.device = device;
   }

   async run(command) {
      return (await this.device.shell(command)).toString();
   }

   async launchCleanBrowser() {
      await this.run(`pm clear ${chromePackage} && pm grant ${chromePackage} android.permission.POST_NOTIFICATIONS`);
      return this.device.launchBrowser({ pkg: chromePackage, baseURL: serverOrigin, locale: "he-IL", args: ["--disable-fre", "--no-first-run"] });
   }

   async measureScreen(page) {
      const [width, height] = (await this.run("wm size")).match(/(\d+)x(\d+)/).slice(1).map(Number);
      await page.goto(calibrationPage);
      for (let attempt = 0; attempt < calibrationAttempts; attempt += 1) {
         await this.run(`input tap ${Math.round(width / 2)} ${Math.round(height / 2)}`);
         await page.waitForTimeout(calibrationPauseMilliseconds);
         const measured = await page.evaluate(() => ({ offset: window.touchOffset, ratio: devicePixelRatio, innerHeight }));
         if (!measured.offset) continue;
         this.screen = { ratio: measured.ratio, offsetX: measured.offset.x, contentBottom: measured.offset.y + measured.innerHeight };
         return;
      }
      throw new Error("The phone did not answer the calibration tap");
   }

   async toScreenPoint(page, { x, y }) {
      const innerHeight = await page.evaluate(() => window.innerHeight);
      const offsetY = this.screen.contentBottom - innerHeight;
      return { x: Math.round((x + this.screen.offsetX) * this.screen.ratio), y: Math.round((y + offsetY) * this.screen.ratio) };
   }

   async tapPoint(page, point) {
      const { x, y } = await this.toScreenPoint(page, point);
      await this.run(`input tap ${x} ${y}`);
   }

   async tap(page, locator) {
      await locator.scrollIntoViewIfNeeded();
      const box = await locator.boundingBox();
      await this.tapPoint(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
   }

   async swipe(page, from, to) {
      const start = await this.toScreenPoint(page, from);
      const end = await this.toScreenPoint(page, to);
      await this.run(`input swipe ${start.x} ${start.y} ${end.x} ${end.y} ${swipeMilliseconds}`);
   }

   async typeOnKeyboard(text) {
      await this.run(`input text '${text.replaceAll(" ", "%s")}'`);
   }

   async isKeyboardShown() {
      return (await this.run("dumpsys input_method")).includes("mInputShown=true");
   }

   async hideKeyboard() {
      if (await this.isKeyboardShown()) await this.pressBack();
   }

   async pressBack() {
      await this.run("input keyevent KEYCODE_BACK");
   }

   async rotate(rotation) {
      await this.run(`settings put system accelerometer_rotation 0; settings put system user_rotation ${rotation}`);
   }

   async readFrontApp() {
      return (await this.run("dumpsys activity activities")).match(/ResumedActivity.*? ([\w.]+)\//)?.[1] ?? "";
   }

   async close() {
      await this.rotate(0);
      await this.device.close();
   }
}
