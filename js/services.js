(function () {
   const cards = [...document.querySelectorAll(".service-card")];
   const grid = document.querySelector(".services-grid");
   const root = document.documentElement;
   const compactLayout = matchMedia("(max-width: 900px)");
   const scrollingLandscape = matchMedia("(orientation: landscape) and (max-height: 500px)");
   const minimumFontRem = 1;
   const maximumRemovedLines = 3;
   const fontStepRem = 0.0625;
   const refitDelay = 150;
   const subpixelTolerancePx = 1;
   let refitTimer = null;

   function isFitting() {
      return !root.classList.contains("a11y-large");
   }

   function isFloating() {
      return isFitting() && compactLayout.matches;
   }

   function getSelectedService() {
      return cards.find(card => card.classList.contains("is-selected"))?.dataset.service;
   }

   function setToggleState(card, isSelected) {
      const button = card.querySelector("button");
      if (isFloating()) {
         button.removeAttribute("aria-pressed");
         button.setAttribute("aria-expanded", isSelected);
         button.setAttribute("aria-controls", `service-text-${card.dataset.service}`);
      } else {
         button.removeAttribute("aria-expanded");
         button.removeAttribute("aria-controls");
         button.setAttribute("aria-pressed", isSelected);
      }
   }

   function clearSelection() {
      cards.forEach(card => {
         card.classList.remove("is-selected");
         setToggleState(card, false);
      });
      grid.style.minHeight = "";
   }

   function reserveSpaceForFloatingCard(card, gridHeight) {
      const style = getComputedStyle(grid);
      const neededHeight = card.offsetHeight + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      grid.style.minHeight = `${Math.max(gridHeight, neededHeight)}px`;
   }

   function selectService(serviceName) {
      clearSelection();
      const card = cards.find(candidate => candidate.dataset.service === serviceName);
      if (!card) return;
      const gridHeight = grid.getBoundingClientRect().height;
      card.classList.add("is-selected");
      setToggleState(card, true);
      if (isFloating()) reserveSpaceForFloatingCard(card, gridHeight);
   }

   function toggleServiceByUser(card) {
      const shouldSelect = !card.classList.contains("is-selected");
      selectService(shouldSelect ? card.dataset.service : null);
      siteAnalytics.trackEvent("service_card_toggle", {
         business_type: card.dataset.service,
         action: shouldSelect ? "highlight" : "unhighlight"
      });
   }

   function getContentSpace(card) {
      const style = getComputedStyle(card);
      const cue = card.querySelector(".service-card-cue");
      const cueSpace = cue.offsetHeight ? cue.offsetHeight + parseFloat(getComputedStyle(cue).marginTop) : 0;
      return card.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - cueSpace;
   }

   function setFontSize(paragraphs, fontSize) {
      paragraphs.forEach(paragraph => {
         paragraph.style.fontSize = fontSize;
      });
   }

   function isPageScrollable() {
      return root.scrollHeight > root.clientHeight;
   }

   function fitFontSize() {
      if (scrollingLandscape.matches) return;
      const paragraphs = [...document.querySelectorAll(".service-card-text p")];
      const rootFontSize = parseFloat(getComputedStyle(root).fontSize);
      let sizeRem = parseFloat(getComputedStyle(paragraphs[0]).fontSize) / rootFontSize;
      while (isPageScrollable() && sizeRem > minimumFontRem) {
         sizeRem -= fontStepRem;
         setFontSize(paragraphs, `${sizeRem}rem`);
      }
   }

   function findOrCreatePreview(card) {
      let preview = card.querySelector(".service-card-preview");
      if (!preview) {
         preview = document.createElement("p");
         preview.className = "service-card-preview";
         card.querySelector(".service-card-content").append(preview);
      }
      return preview;
   }

   function getMaxPreviewHeight(card, preview, removedLines) {
      const style = getComputedStyle(preview);
      const lineHeight = parseFloat(style.lineHeight);
      const space = getContentSpace(card) - card.querySelector("h2").offsetHeight - parseFloat(style.marginTop);
      const minimumLines = scrollingLandscape.matches ? 2 : 1;
      return Math.max(minimumLines, Math.floor(space / lineHeight) - removedLines) * lineHeight + subpixelTolerancePx;
   }

   function truncatePreview(preview, words, maxHeight) {
      let low = 1;
      let high = words.length - 1;
      while (low < high) {
         const middle = Math.ceil((low + high) / 2);
         preview.textContent = `${words.slice(0, middle).join(" ")}…`;
         if (preview.offsetHeight <= maxHeight) low = middle;
         else high = middle - 1;
      }
      preview.textContent = `${words.slice(0, low).join(" ").replace(/[.,:;]$/, "")}…`;
   }

   function fitPreview(card, removedLines) {
      const preview = findOrCreatePreview(card);
      const words = [...card.querySelectorAll(".service-card-text p")].map(paragraph => paragraph.textContent.trim()).join(" ").split(/\s+/);
      const maxHeight = getMaxPreviewHeight(card, preview, removedLines);
      preview.textContent = words.join(" ");
      if (preview.offsetHeight > maxHeight) truncatePreview(preview, words, maxHeight);
   }

   function fitPreviews(removedLines) {
      cards.forEach(card => {
         findOrCreatePreview(card).textContent = "";
      });
      cards.forEach(card => fitPreview(card, removedLines));
   }

   function fitCards() {
      if (!compactLayout.matches) return fitFontSize();
      fitPreviews(0);
      if (scrollingLandscape.matches) return;
      for (let removedLines = 1; removedLines <= maximumRemovedLines && isPageScrollable(); removedLines += 1) {
         fitPreviews(removedLines);
      }
      grid.classList.toggle("is-minimal", isPageScrollable());
   }

   function closeFloatingCardOutside(target) {
      const selectedCard = cards.find(card => card.classList.contains("is-selected"));
      if (isFloating() && selectedCard && !selectedCard.contains(target)) clearSelection();
   }

   function closeFloatingCardWithEscape(event) {
      const selectedCard = cards.find(card => card.classList.contains("is-selected"));
      if (event.key !== "Escape" || event.defaultPrevented || !isFloating() || !selectedCard) return;
      const hasCardFocus = selectedCard.contains(document.activeElement);
      clearSelection();
      if (hasCardFocus) selectedCard.querySelector("button").focus();
   }

   function refit() {
      const selectedService = getSelectedService();
      clearSelection();
      grid.classList.remove("is-minimal");
      setFontSize(document.querySelectorAll(".service-card p"), "");
      if (isFitting()) fitCards();
      selectService(selectedService);
   }

   function scheduleRefit() {
      clearTimeout(refitTimer);
      refitTimer = setTimeout(refit, refitDelay);
   }

   cards.forEach(card => card.addEventListener("click", event => {
      if (!event.target.closest("a")) toggleServiceByUser(card);
   }));
   document.addEventListener("click", event => closeFloatingCardOutside(event.target));
   document.addEventListener("focusin", event => closeFloatingCardOutside(event.target));
   document.addEventListener("keydown", closeFloatingCardWithEscape);
   addEventListener("resize", scheduleRefit);
   new MutationObserver(scheduleRefit).observe(root, { attributes: true, attributeFilter: ["class", "style"] });

   refit();
   selectService(location.hash.slice(1));
   document.fonts?.ready.then(refit);
})();
