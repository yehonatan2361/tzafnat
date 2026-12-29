(function () {
   const panelInertSelector = ".skip-link, .brand, .menu-toggle, .site-menu, main, .site-footer, .cookie-banner";
   const { button, panel, find, findAll, setInert } = accessibilityInterface;
   const settingsStore = accessibilitySettings;
   let settings = settingsStore.read();
   let shouldCancelTouchEnd = false;

   function renderSettings() {
      settingsStore.apply(settings);
      find("#text-size-label").textContent = settingsStore.textSizes[settings.textSize].label;
      findAll("[data-option]").forEach(optionButton => {
         optionButton.setAttribute("aria-pressed", settings.options.includes(optionButton.dataset.option));
      });
   }

   function updateSettings(changes) {
      settings = { ...settings, ...changes };
      settingsStore.save(settings);
      renderSettings();
   }

   function setPanelOpen(isOpen) {
      panel.hidden = !isOpen;
      button.setAttribute("aria-expanded", isOpen);
      setInert(panelInertSelector, isOpen);
   }

   function openPanel() {
      setPanelOpen(true);
      find(".close", panel).focus();
   }

   function closePanel() {
      setPanelOpen(false);
      focusPanelOpener();
   }

   function focusPanelOpener() {
      button.focus();
   }

   function changeTextSize(step) {
      const lastSizeIndex = settingsStore.textSizes.length - 1;
      updateSettings({ textSize: Math.min(Math.max(settings.textSize + step, 0), lastSizeIndex) });
   }

   function toggleOption(option) {
      const options = settings.options.includes(option)
         ? settings.options.filter(name => name !== option)
         : [...settings.options, option];
      updateSettings({ options });
   }

   findAll("[data-step]").forEach(stepButton => {
      stepButton.addEventListener("click", () => changeTextSize(Number(stepButton.dataset.step)));
   });
   findAll("[data-option]").forEach(optionButton => {
      optionButton.addEventListener("click", () => toggleOption(optionButton.dataset.option));
   });
   find(".reset").addEventListener("click", () => updateSettings(settingsStore.createDefaultSettings()));
   find(".close", panel).addEventListener("click", closePanel);
   button.addEventListener("click", () => {
      if (panel.hidden) openPanel();
      else closePanel();
   });

   document.addEventListener("pointerdown", event => {
      const isOutsidePanel = !panel.hidden && !event.target.closest(".a11y-panel, .a11y-button");
      shouldCancelTouchEnd = isOutsidePanel && event.pointerType !== "mouse";
      if (isOutsidePanel) closePanel();
   });
   document.addEventListener("touchend", event => {
      if (shouldCancelTouchEnd && event.cancelable) event.preventDefault();
      shouldCancelTouchEnd = false;
   }, { passive: false });
   document.addEventListener("touchcancel", () => {
      shouldCancelTouchEnd = false;
   });
   document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !event.defaultPrevented && !panel.hidden) closePanel();
   });

   window.addEventListener("pageshow", event => {
      if (!event.persisted) return;
      settings = settingsStore.read(settings);
      renderSettings();
   });

   window.accessibilityOptions = {
      hidePanel: () => setPanelOpen(false),
      focusPanelOpener
   };

   renderSettings();
})();
