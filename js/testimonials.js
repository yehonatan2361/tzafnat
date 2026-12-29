(function () {
   const autoAdvanceDelay = 6000;
   const cardAlignmentTolerance = 4;
   const gestureStartDistance = 10;
   const dragStepDistance = 60;
   const refitDelay = 150;
   const subpixelTolerancePx = 1;
   const toggleIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
   const arrowKeyDirections = { ArrowLeft: "next", ArrowRight: "previous" };
   const track = document.querySelector(".testimonial-track");
   const cards = [...track.querySelectorAll(".testimonial")];
   const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
   let isPointerHovering = false;
   let isTouching = false;
   let gesture = null;
   let dragStart = null;
   let refitTimer = null;

   function isMotionStopped() {
      return reducedMotion.matches || document.documentElement.classList.contains("a11y-motion");
   }

   function isCarouselPaused() {
      return isPointerHovering || isTouching || track.matches(":focus-visible, :has(:focus-visible), :has(.is-expanded)");
   }

   function getTrackStart() {
      return track.getBoundingClientRect().right;
   }

   function findTargetCard(direction) {
      const trackStart = getTrackStart();
      if (direction === "next") {
         return cards.find(card => card.getBoundingClientRect().right < trackStart - cardAlignmentTolerance);
      }
      return [...cards].reverse().find(card => card.getBoundingClientRect().right > trackStart + cardAlignmentTolerance);
   }

   function findCardPosition(direction) {
      const targetCard = findTargetCard(direction);
      if (!targetCard) return null;
      return track.scrollLeft + targetCard.getBoundingClientRect().right - getTrackStart();
   }

   function scrollToPosition(position) {
      track.scrollTo({ left: position, behavior: isMotionStopped() ? "auto" : "smooth" });
   }

   function moveByCard(direction) {
      if (direction === "next" && isTrackAtEnd()) return false;
      const position = findCardPosition(direction);
      if (position === null) return false;
      scrollToPosition(position);
      return true;
   }

   function isTrackAtEnd() {
      return Math.abs(track.scrollLeft) + track.clientWidth >= track.scrollWidth - cardAlignmentTolerance;
   }

   function advanceAutomatically() {
      if (isCarouselPaused() || isMotionStopped() || document.hidden || !track.offsetParent) return;
      if (!moveByCard("next")) track.scrollTo({ left: 0, behavior: "smooth" });
   }

   function startGesture() {
      gesture = { startScrollLeft: track.scrollLeft, isTracked: false };
   }

   function trackGestureOnce() {
      if (!gesture || gesture.isTracked) return;
      const distance = track.scrollLeft - gesture.startScrollLeft;
      if (Math.abs(distance) < gestureStartDistance) return;
      gesture.isTracked = true;
      siteAnalytics.trackEvent("testimonial_swipe", { direction: distance < 0 ? "next" : "previous" });
   }

   function endGesture() {
      gesture = null;
   }

   function setUpAutoAdvance() {
      track.addEventListener("pointerenter", event => {
         isPointerHovering = event.pointerType !== "touch";
      });
      track.addEventListener("pointerleave", event => {
         if (event.pointerType !== "touch") isPointerHovering = false;
      });
      track.addEventListener("touchstart", () => {
         isTouching = true;
      }, { passive: true });
      ["touchend", "touchcancel"].forEach(name => track.addEventListener(name, () => {
         isTouching = false;
      }));
      setInterval(advanceAutomatically, autoAdvanceDelay);
   }

   function setUpSwipeTracking() {
      track.addEventListener("touchstart", startGesture, { passive: true });
      ["touchend", "touchcancel"].forEach(name => track.addEventListener(name, endGesture));
      track.addEventListener("scroll", trackGestureOnce, { passive: true });
   }

   function setUpMouseDragging() {
      track.addEventListener("pointerdown", event => {
         if (event.pointerType !== "mouse" || event.target.closest("button")) return;
         dragStart = { x: event.clientX, scrollLeft: track.scrollLeft };
         startGesture();
         track.classList.add("is-dragging");
         track.setPointerCapture(event.pointerId);
      });
      track.addEventListener("pointermove", event => {
         if (dragStart) track.scrollLeft = dragStart.scrollLeft - (event.clientX - dragStart.x);
      });
      ["pointerup", "pointercancel"].forEach(name => track.addEventListener(name, finishMouseDrag));
   }

   function finishMouseDrag(event) {
      if (!dragStart) return;
      const distance = event.clientX - dragStart.x;
      const position = Math.abs(distance) < dragStepDistance ? null : findCardPosition(distance > 0 ? "next" : "previous");
      dragStart = null;
      endGesture();
      track.classList.remove("is-dragging");
      if (position !== null) scrollToPosition(position);
   }

   function setUpArrowKeys() {
      track.addEventListener("keydown", event => {
         const direction = arrowKeyDirections[event.key];
         if (!direction || event.altKey || event.ctrlKey || event.metaKey) return;
         event.preventDefault();
         if (moveByCard(direction)) siteAnalytics.trackEvent("testimonial_swipe", { direction });
      });
   }

   function setExpanded(card, isExpanded) {
      const button = card.querySelector(".testimonial-toggle");
      const label = isExpanded ? "סגירה" : "קראו עוד";
      const author = card.querySelector("footer").firstChild.textContent.trim();
      card.classList.toggle("is-expanded", isExpanded);
      card.classList.toggle("is-collapsed", !isExpanded);
      button.setAttribute("aria-expanded", isExpanded);
      button.setAttribute("aria-label", `${label}, ההמלצה של ${author}`);
      button.querySelector("span").textContent = label;
   }

   function toggleByUser(card) {
      const shouldExpand = !card.classList.contains("is-expanded");
      setExpanded(card, shouldExpand);
      if (!shouldExpand) card.scrollIntoView({ block: "nearest", inline: "nearest" });
   }

   function addToggle(card) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "testimonial-toggle";
      button.innerHTML = `<span></span>${toggleIcon}`;
      button.addEventListener("click", () => toggleByUser(card));
      card.querySelector(".testimonial-text").after(button);
   }

   function isTextCut(card) {
      const text = card.querySelector(".testimonial-text");
      return text.scrollHeight > text.clientHeight + subpixelTolerancePx;
   }

   function fitTexts() {
      const expandedCards = cards.filter(card => card.classList.contains("is-expanded"));
      cards.forEach(card => setExpanded(card, false));
      const longCards = cards.filter(isTextCut);
      cards.forEach(card => {
         card.querySelector(".testimonial-toggle").hidden = !longCards.includes(card);
      });
      track.style.setProperty("--collapsed-card-height", `${cards[0].offsetHeight}px`);
      expandedCards.filter(card => longCards.includes(card)).forEach(card => setExpanded(card, true));
   }

   function scheduleRefit() {
      clearTimeout(refitTimer);
      refitTimer = setTimeout(fitTexts, refitDelay);
   }

   function setUpReadMore() {
      cards.forEach(addToggle);
      fitTexts();
      document.fonts?.ready.then(fitTexts);
      addEventListener("resize", scheduleRefit);
      new MutationObserver(scheduleRefit).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
   }

   setUpReadMore();
   setUpAutoAdvance();
   setUpSwipeTracking();
   setUpMouseDragging();
   setUpArrowKeys();
})();
