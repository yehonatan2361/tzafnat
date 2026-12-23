(function () {
   const form = document.getElementById("contact-form");
   const messageField = form.elements.message;
   const root = document.documentElement;
   const phoneLayout = matchMedia("(max-width: 800px)");
   const compactSteps = ["is-compact-contact", "is-tight-form", "is-paired-form"];
   const messageMinHeightRem = 3;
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

   function getOverflowBelowScreen(barHeight) {
      const formBottom = form.getBoundingClientRect().bottom + scrollY;
      return formBottom - (innerHeight - barHeight) + remToPixels(bottomMarginRem);
   }

   function getOverflowAfterShrinkingMessage(barHeight) {
      return getOverflowBelowScreen(barHeight) - (messageField.offsetHeight - remToPixels(messageMinHeightRem));
   }

   function compactUntilFits(barHeight) {
      for (const step of compactSteps) {
         if (getOverflowAfterShrinkingMessage(barHeight) <= 0) return;
         document.body.classList.add(step);
      }
   }

   function fitMessageHeight(barHeight) {
      const availableHeight = messageField.offsetHeight - getOverflowBelowScreen(barHeight);
      const height = Math.min(remToPixels(messageMaxHeightRem), Math.max(remToPixels(messageMinHeightRem), availableHeight));
      messageField.style.height = `${height}px`;
   }

   function fitFormToScreen() {
      resetFit();
      if (!shouldFit()) return;
      const barHeight = document.querySelector(".contact-bar").offsetHeight;
      compactUntilFits(barHeight);
      fitMessageHeight(barHeight);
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
