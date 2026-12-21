(function () {
   const cards = [...document.querySelectorAll(".service-card")];
   const root = document.documentElement;
   const compactLayout = matchMedia("(max-width: 900px)");
   const openDirections = ["opens-down", "opens-middle", "opens-up"];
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

   function clearSelection() {
      cards.forEach(card => {
         card.classList.remove("is-selected", ...openDirections);
         card.style.height = "";
         card.querySelector("button").setAttribute("aria-pressed", false);
      });
   }

   function selectService(serviceName) {
      clearSelection();
      const card = cards.find(candidate => candidate.dataset.service === serviceName);
      if (!card) return;
      if (isFitting() && compactLayout.matches) {
         card.style.height = `${card.offsetHeight}px`;
         card.classList.add(openDirections[cards.indexOf(card)]);
      }
      card.classList.add("is-selected");
      card.querySelector("button").setAttribute("aria-pressed", true);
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
      return card.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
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
      return Math.max(1, Math.floor(space / lineHeight)) * lineHeight + 1;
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
