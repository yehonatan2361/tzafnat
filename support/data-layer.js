export function installDataLayerRecorder(context) {
   return context.addInitScript(() => {
      const storageKey = "__dataLayerLog";
      const readLog = () => {
         try {
            return JSON.parse(sessionStorage.getItem(storageKey)) || [];
         } catch {
            return [];
         }
      };
      const normalize = entry => {
         const isArgumentsObject = Object.prototype.toString.call(entry) === "[object Arguments]";
         if (isArgumentsObject || Array.isArray(entry)) {
            const parts = Array.from(entry);
            const argumentTypes = parts.slice(1).map(part => Object.prototype.toString.call(part).slice(8, -1));
            return { command: parts[0], args: parts.slice(1), isArgumentsObject, argumentTypes };
         }
         return { object: entry };
      };
      const record = entry => {
         let normalized;
         try {
            normalized = JSON.parse(JSON.stringify(normalize(entry)));
         } catch {
            normalized = { unreadable: true };
         }
         const log = readLog();
         log.push(normalized);
         sessionStorage.setItem(storageKey, JSON.stringify(log));
      };
      let currentLayer;
      Object.defineProperty(window, "dataLayer", {
         configurable: true,
         get() {
            return currentLayer;
         },
         set(value) {
            currentLayer = value;
            if (!Array.isArray(value) || value.__isRecorded) return;
            Object.defineProperty(value, "__isRecorded", { value: true });
            const originalPush = value.push;
            value.push = function (...items) {
               items.forEach(record);
               return originalPush.apply(this, items);
            };
            value.forEach(record);
         }
      });
   });
}

export async function readDataLayerEntries(page) {
   return page.evaluate(() => JSON.parse(sessionStorage.getItem("__dataLayerLog") || "[]"));
}

export function entriesToEvents(entries) {
   return entries
      .filter(entry => entry.command === "event" && entry.isArgumentsObject)
      .map(entry => ({ name: entry.args[0], params: entry.args[1] || {} }));
}

export function entriesToConsentCalls(entries) {
   return entries
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => entry.command === "consent")
      .map(({ entry, index }) => ({ index, action: entry.args[0], state: entry.args[1] || {} }));
}

export function entriesToCommands(entries) {
   return entries.filter(entry => typeof entry.command === "string");
}

export function entriesToObjects(entries) {
   return entries.filter(entry => entry.object !== undefined);
}

export async function readEvents(page) {
   return entriesToEvents(await readDataLayerEntries(page));
}

export async function readApplicationEvents(page) {
   const events = await readEvents(page);
   return events.filter(event => !event.name.startsWith("gtm."));
}

export async function readEventsNamed(page, eventName) {
   const events = await readEvents(page);
   return events.filter(event => event.name === eventName);
}

export async function clearDataLayerLog(page) {
   await page.evaluate(() => sessionStorage.removeItem("__dataLayerLog"));
}
