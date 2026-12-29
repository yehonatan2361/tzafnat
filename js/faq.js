(function () {
   const bottomClearance = 12;
   const header = document.querySelector(".site-header");
   const contactBar = document.querySelector(".contact-bar");

   function shouldReduceMotion() {
      return matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("a11y-motion");
   }

   function scrollAnswerAboveBottomObstacle(item) {
      const itemRect = item.getBoundingClientRect();
      const bottomObstacle = document.querySelector(".cookie-banner") ?? contactBar;
      const hiddenHeight = itemRect.bottom - (bottomObstacle.getBoundingClientRect().top - bottomClearance);
      const scrollableUntilHeader = Math.max(itemRect.top - header.getBoundingClientRect().bottom, 0);
      const distance = Math.min(hiddenHeight, scrollableUntilHeader);
      if (distance <= 0) return;
      window.scrollBy({ top: distance, behavior: shouldReduceMotion() ? "instant" : "smooth" });
   }

   document.querySelectorAll(".faq summary").forEach(summary => summary.addEventListener("click", () => {
      const item = summary.parentElement;
      if (item.open) return;
      siteAnalytics.trackEvent("faq_open", { question: summary.querySelector("h2").textContent.trim() });
      item.addEventListener("toggle", () => {
         if (item.open) scrollAnswerAboveBottomObstacle(item);
      }, { once: true });
   }));
})();
