(function () {
   const cards = [...document.querySelectorAll(".service-card")];
   const root = document.documentElement;
   const compactLayout = matchMedia("(max-width: 900px)");
   const minimumFontRem = 0.8125;
   const fontStepRem = 0.0625;
   const refitDelay = 150;
   let refitTimer = null;

   function isFitting() {
      return !root.classList.contains("a11y-large");
   }

   function getSelectedService() {
      return cards.find(card => card.classList.contains("is-selected"))?.dataset.service;
   }

   function setToggleState(card, isSelected) {
      const button = card.querySelector("button");
      const isExpandable = isFitting() && compactLayout.matches;
      if (isExpandable) {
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
         card.style.minHeight = "";
         setToggleState(card, false);
      });
   }

   function selectService(serviceName) {
      clearSelection();
      const card = cards.find(candidate => candidate.dataset.service === serviceName);
      if (!card) return;
      if (isFitting() && compactLayout.matches) {
         cards.forEach(otherCard => {
            otherCard.style.minHeight = `${otherCard.offsetHeight}px`;
         });
      }
      card.classList.add("is-selected");
      setToggleState(card, true);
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

   function overflows(card) {
      return card.querySelector(".service-card-content").offsetHeight > getContentSpace(card);
   }

   function fitFontSize() {
      const paragraphs = [...document.querySelectorAll(".service-card-text p")];
      const rootFontSize = parseFloat(getComputedStyle(root).fontSize);
      let sizeRem = parseFloat(getComputedStyle(paragraphs[0]).fontSize) / rootFontSize;
      while (cards.some(overflows) && sizeRem > minimumFontRem) {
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

   function getMaxPreviewHeight(card, preview) {
      const style = getComputedStyle(preview);
      const lineHeight = parseFloat(style.lineHeight);
      const space = getContentSpace(card) - card.querySelector("h2").offsetHeight - parseFloat(style.marginTop);
      return Math.max(2, Math.floor(space / lineHeight)) * lineHeight + 1;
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

   function fitPreview(card) {
      const preview = findOrCreatePreview(card);
      const words = [...card.querySelectorAll(".service-card-text p")].map(paragraph => paragraph.textContent.trim()).join(" ").split(/\s+/);
      const maxHeight = getMaxPreviewHeight(card, preview);
      preview.textContent = words.join(" ");
      if (preview.offsetHeight > maxHeight) truncatePreview(preview, words, maxHeight);
   }

   function fitCards() {
      if (!compactLayout.matches) return fitFontSize();
      cards.forEach(fitPreview);
   }

   function refit() {
      const selectedService = getSelectedService();
      clearSelection();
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
   addEventListener("resize", scheduleRefit);
   new MutationObserver(scheduleRefit).observe(root, { attributes: true, attributeFilter: ["class"] });

   refit();
   selectService(location.hash.slice(1));
   document.fonts?.ready.then(refit);
})();
