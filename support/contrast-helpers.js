export const minimumNormalTextRatio = 4.5;
export const minimumLargeTextRatio = 3;
export const minimumNonTextRatio = 3;

const hiddenFloatingElementsStyle = ".site-header, .whatsapp-button, .a11y-button { visibility: hidden !important; }";
const transparentTextStyle = "[data-contrast-target], [data-contrast-target] * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; }";

function linearChannel(value) {
   const scaled = value / 255;
   return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance([red, green, blue]) {
   return 0.2126 * linearChannel(red) + 0.7152 * linearChannel(green) + 0.0722 * linearChannel(blue);
}

export function contrastRatio(firstColor, secondColor) {
   const first = relativeLuminance(firstColor);
   const second = relativeLuminance(secondColor);
   return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

export function parseCssColor(value) {
   const numbers = value.match(/[\d.]+/g).map(Number);
   if (value.startsWith("color(")) {
      const [red, green, blue, alpha = 1] = numbers;
      return [Math.round(red * 255), Math.round(green * 255), Math.round(blue * 255), alpha];
   }
   const [red, green, blue, alpha = 1] = numbers;
   return [red, green, blue, alpha];
}

export function isCloseToColor(actualColor, expectedColor, tolerance = 2) {
   return expectedColor.every((channel, index) => Math.abs(actualColor[index] - channel) <= tolerance);
}

export async function readComputedColors(locator) {
   const colors = await locator.evaluate(element => {
      const style = getComputedStyle(element);
      return { color: style.color, backgroundColor: style.backgroundColor };
   });
   return { color: parseCssColor(colors.color), backgroundColor: parseCssColor(colors.backgroundColor) };
}

async function readTextLines(locator) {
   return locator.evaluate(element => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const lines = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
         if (!node.textContent.trim()) continue;
         const range = document.createRange();
         range.selectNodeContents(node);
         const color = getComputedStyle(node.parentElement).color;
         for (const rect of range.getClientRects()) {
            if (rect.width < 1 || rect.height < 1) continue;
            lines.push({
               left: rect.left + window.scrollX,
               top: rect.top + window.scrollY,
               right: rect.right + window.scrollX,
               bottom: rect.bottom + window.scrollY,
               color
            });
         }
      }
      return lines;
   });
}

function buildClip(lines) {
   const left = Math.floor(Math.min(...lines.map(line => line.left)));
   const top = Math.floor(Math.min(...lines.map(line => line.top)));
   const right = Math.ceil(Math.max(...lines.map(line => line.right)));
   const bottom = Math.ceil(Math.max(...lines.map(line => line.bottom)));
   return { x: left, y: top, width: right - left, height: bottom - top };
}

async function analyzeScreenshot(page, { screenshot, clip, lines, shouldDetectTextColor }) {
   return page.evaluate(async ({ pngBase64, clipRect, textLines, shouldDetect }) => {
      const linear = value => {
         const scaled = value / 255;
         return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
      };
      const luminance = ([red, green, blue]) => 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
      const ratio = (first, second) => {
         const firstLuminance = luminance(first);
         const secondLuminance = luminance(second);
         return (Math.max(firstLuminance, secondLuminance) + 0.05) / (Math.min(firstLuminance, secondLuminance) + 0.05);
      };
      const parseColor = value => {
         const numbers = value.match(/[\d.]+/g).map(Number);
         return value.startsWith("color(") ? numbers.slice(0, 3).map(channel => Math.round(channel * 255)) : numbers.slice(0, 3);
      };
      const bytes = Uint8Array.from(atob(pngBase64), character => character.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
      if (bitmap.width !== clipRect.width || bitmap.height !== clipRect.height) {
         throw new Error(`screenshot is ${bitmap.width}x${bitmap.height} but the clip is ${clipRect.width}x${clipRect.height}; the text is not fully inside the viewport`);
      }
      const canvas = Object.assign(document.createElement("canvas"), { width: bitmap.width, height: bitmap.height });
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.drawImage(bitmap, 0, 0);
      const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
      const colorCounts = new Map();
      let minimumRatio = Infinity;
      let worstBackground = null;
      let sampledPixels = 0;
      for (const line of textLines) {
         const textColor = parseColor(line.color);
         const firstColumn = Math.max(0, Math.floor(line.left - clipRect.x));
         const lastColumn = Math.min(bitmap.width, Math.ceil(line.right - clipRect.x));
         const firstRow = Math.max(0, Math.floor(line.top - clipRect.y));
         const lastRow = Math.min(bitmap.height, Math.ceil(line.bottom - clipRect.y));
         for (let row = firstRow; row < lastRow; row += 1) {
            for (let column = firstColumn; column < lastColumn; column += 1) {
               const offset = (row * bitmap.width + column) * 4;
               const pixel = [pixels[offset], pixels[offset + 1], pixels[offset + 2]];
               sampledPixels += 1;
               if (shouldDetect) {
                  const key = pixel.join(",");
                  colorCounts.set(key, (colorCounts.get(key) || 0) + 1);
               } else {
                  const pixelRatio = ratio(textColor, pixel);
                  if (pixelRatio < minimumRatio) {
                     minimumRatio = pixelRatio;
                     worstBackground = pixel;
                  }
               }
            }
         }
      }
      if (!shouldDetect) return { minimumRatio, worstBackground, sampledPixels };
      const [backgroundKey] = [...colorCounts.entries()].sort((first, second) => second[1] - first[1])[0];
      const backgroundColor = backgroundKey.split(",").map(Number);
      let textColor = backgroundColor;
      let detectedRatio = 1;
      for (const key of colorCounts.keys()) {
         const candidate = key.split(",").map(Number);
         const candidateRatio = ratio(candidate, backgroundColor);
         if (candidateRatio > detectedRatio) {
            detectedRatio = candidateRatio;
            textColor = candidate;
         }
      }
      return { ratio: detectedRatio, backgroundColor, textColor, sampledPixels };
   }, { pngBase64: screenshot.toString("base64"), clipRect: clip, textLines: lines, shouldDetect: shouldDetectTextColor });
}

export async function measureTextOverBackgroundPixels(page, locator) {
   await locator.scrollIntoViewIfNeeded();
   const lines = await readTextLines(locator);
   if (lines.length === 0) throw new Error("the element has no text to measure");
   const clip = buildClip(lines);
   await locator.evaluate(element => element.setAttribute("data-contrast-target", ""));
   try {
      const screenshot = await page.screenshot({
         clip,
         animations: "disabled",
         scale: "css",
         style: `${hiddenFloatingElementsStyle} ${transparentTextStyle}`
      });
      return await analyzeScreenshot(page, { screenshot, clip, lines, shouldDetectTextColor: false });
   } finally {
      await locator.evaluate(element => element.removeAttribute("data-contrast-target"));
   }
}

export async function measureRenderedTextContrast(page, locator) {
   await locator.scrollIntoViewIfNeeded();
   const lines = await readTextLines(locator);
   if (lines.length === 0) throw new Error("the element has no text to measure");
   const clip = buildClip(lines);
   const screenshot = await page.screenshot({
      clip,
      animations: "disabled",
      scale: "css",
      style: hiddenFloatingElementsStyle
   });
   return analyzeScreenshot(page, { screenshot, clip, lines, shouldDetectTextColor: true });
}
