(function () {
   const form = document.getElementById("contact-form");
   const messageField = form.elements.message;
   const contactBar = document.querySelector(".contact-bar");
   const root = document.documentElement;
   const phoneLayout = matchMedia("(max-width: 800px)");
   const compactSteps = ["is-compact-contact", "is-tight-form", "is-dense-form"];
   const messageMinHeightRem = 2.25;
   const messageMaxHeightRem = 10;
   const bottomMarginRem = 0.5;
   const fitDelay = 150;
   let fitTimer = null;

   function remToPixels(rem) {
      return rem * parseFloat(getComputedStyle(root).fontSize);
   }

   function shouldFit() {
      return phoneLayout.matches && !form.hidden && !root.classList.contains("a11y-large");
   }

   function resetFit() {
      messageField.style.height = "";
      document.body.classList.remove(...compactSteps);
   }

   function getOverflowBelowScreen() {
      const formBottom = form.getBoundingClientRect().bottom + scrollY;
      return formBottom - (innerHeight - contactBar.offsetHeight) + remToPixels(bottomMarginRem);
   }

   function getOverflowAfterShrinkingMessage() {
      return getOverflowBelowScreen() - (messageField.offsetHeight - remToPixels(messageMinHeightRem));
   }

   function compactUntilFits() {
      for (const step of compactSteps) {
         if (getOverflowAfterShrinkingMessage() <= 0) return;
         document.body.classList.add(step);
      }
   }

   function fitMessageHeight() {
      const availableHeight = messageField.offsetHeight - getOverflowBelowScreen();
      const height = Math.min(remToPixels(messageMaxHeightRem), Math.max(remToPixels(messageMinHeightRem), availableHeight));
      messageField.style.height = `${height}px`;
   }

   function fitFormToScreen() {
      resetFit();
      if (!shouldFit()) return;
      compactUntilFits();
      fitMessageHeight();
   }

   function scheduleFit() {
      clearTimeout(fitTimer);
      fitTimer = setTimeout(fitFormToScreen, fitDelay);
   }

   addEventListener("resize", scheduleFit);
   new MutationObserver(scheduleFit).observe(root, { attributes: true, attributeFilter: ["class"] });
   fitFormToScreen();
   document.fonts?.ready.then(fitFormToScreen);
})();
