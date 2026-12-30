(function () {
   const storageKey = "tzafnat-accessibility";
   const textSizes = [
      { label: "רגיל", scale: "100%" },
      { label: "גדול", scale: "115%" },
      { label: "גדול מאוד", scale: "130%" },
      { label: "הכי גדול", scale: "150%" }
   ];
   const optionNames = ["contrast", "gray", "links", "font", "motion", "focus", "cursor"];
   let unsavedSettings = null;

   function createDefaultSettings() {
      return { textSize: 0, options: [] };
   }

   function isPlainObject(value) {
      return typeof value === "object" && value !== null && !Array.isArray(value);
   }

   function normalizeSettings(storedValue) {
      const source = isPlainObject(storedValue) ? storedValue : {};
      const settings = createDefaultSettings();
      if (Number.isInteger(source.textSize) && source.textSize >= 0 && source.textSize < textSizes.length) {
         settings.textSize = source.textSize;
      }
      if (Array.isArray(source.options)) {
         settings.options = optionNames.filter(name => source.options.includes(name));
      }
      return settings;
   }

   function readSettings(fallbackSettings = createDefaultSettings()) {
      if (unsavedSettings) return unsavedSettings;
      try {
         return normalizeSettings(JSON.parse(localStorage.getItem(storageKey)));
      } catch {
         return fallbackSettings;
      }
   }

   function saveSettings(settings) {
      try {
         localStorage.setItem(storageKey, JSON.stringify(settings));
         unsavedSettings = null;
      } catch {
         unsavedSettings = settings;
      }
   }

   function applySettings(settings) {
      const root = document.documentElement;
      root.style.fontSize = textSizes[settings.textSize].scale;
      root.classList.toggle("a11y-large", settings.textSize > 0);
      optionNames.forEach(name => root.classList.toggle(`a11y-${name}`, settings.options.includes(name)));
   }

   window.accessibilitySettings = {
      textSizes,
      createDefaultSettings,
      read: readSettings,
      save: saveSettings,
      apply: applySettings
   };

   applySettings(readSettings());
})();
