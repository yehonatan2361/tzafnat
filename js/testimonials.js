(function () {
   const autoAdvanceDelay = 6000;
   const cardAlignmentTolerance = 4;
   const gestureStartDistance = 10;
   const arrowKeyDirections = { ArrowLeft: "next", ArrowRight: "previous" };
   const track = document.querySelector(".testimonial-track");
   const cards = [...track.querySelectorAll(".testimonial:not(.is-empty)")];
   const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
   let isPointerHovering = false;
   let isTouching = false;
   let gesture = null;
   let dragStart = null;

   function isMotionStopped() {
      return reducedMotion.matches || document.documentElement.classList.contains("a11y-motion");
   }

   function isCarouselPaused() {
      return isPointerHovering || isTouching || track.matches(":focus-visible");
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

   function moveByCard(direction) {
      const targetCard = findTargetCard(direction);
      if (!targetCard) return false;
      track.scrollBy({
         left: targetCard.getBoundingClientRect().right - getTrackStart(),
         behavior: isMotionStopped() ? "auto" : "smooth"
      });
      return true;
   }

   function isTrackAtEnd() {
      return Math.abs(track.scrollLeft) + track.clientWidth >= track.scrollWidth - cardAlignmentTolerance;
   }

   function advanceAutomatically() {
      if (isCarouselPaused() || isMotionStopped() || document.hidden || !track.offsetParent) return;
      if (isTrackAtEnd() || !moveByCard("next")) track.scrollTo({ left: 0, behavior: "smooth" });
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
         if (event.pointerType !== "mouse") return;
         dragStart = { x: event.clientX, scrollLeft: track.scrollLeft };
         startGesture();
         track.classList.add("is-dragging");
         track.setPointerCapture(event.pointerId);
      });
      track.addEventListener("pointermove", event => {
         if (dragStart) track.scrollLeft = dragStart.scrollLeft - (event.clientX - dragStart.x);
      });
      ["pointerup", "pointercancel"].forEach(name => track.addEventListener(name, () => {
         dragStart = null;
         endGesture();
         track.classList.remove("is-dragging");
      }));
   }

   function setUpArrowKeys() {
      track.addEventListener("keydown", event => {
         const direction = arrowKeyDirections[event.key];
         if (!direction) return;
         event.preventDefault();
         if (moveByCard(direction)) siteAnalytics.trackEvent("testimonial_swipe", { direction });
      });
   }

   setUpAutoAdvance();
   setUpSwipeTracking();
   setUpMouseDragging();
   setUpArrowKeys();
})();
