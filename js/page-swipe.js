(function () {
   const storageKey = "tzafnat-page-swipe";
   const screenEdgeWidth = 24;
   const minimumDistance = 60;
   const horizontalRatio = 2;
   const maximumDuration = 800;
   const boundaryNudgeDistance = 24;
   const boundaryNudgeDuration = 260;
   const zoomTolerance = 0.01;
   const ignoredSelector = ".testimonial-track, input, textarea, select, iframe";
   const typedFieldSelector = ":is(main, .contact-dialog) input:not([type='hidden'], [type='checkbox']), :is(main, .contact-dialog) textarea";
   const root = document.documentElement;
   const isAppleBrowser = navigator.vendor.includes("Apple");
   const canAnimatePageChange = "onpagereveal" in window && !isAppleBrowser;
   let swipeStart = null;
   let transitionStyle = null;

   function isMotionStopped() {
      return matchMedia("(prefers-reduced-motion: reduce)").matches || root.classList.contains("a11y-motion");
   }

   function takeStoredDirection() {
      try {
         const direction = sessionStorage.getItem(storageKey);
         sessionStorage.removeItem(storageKey);
         return direction;
      } catch {
         return null;
      }
   }

   function storeDirection(direction) {
      try {
         sessionStorage.setItem(storageKey, direction);
         return true;
      } catch {
         return false;
      }
   }

   function enablePageAnimation(direction) {
      root.dataset.swipe = direction;
      transitionStyle = document.createElement("style");
      transitionStyle.textContent = "@view-transition { navigation: auto; }";
      document.head.append(transitionStyle);
   }

   function disablePageAnimation() {
      delete root.dataset.swipe;
      transitionStyle?.remove();
      transitionStyle = null;
   }

   function continueAnimationFromPreviousPage() {
      const direction = takeStoredDirection();
      if (!direction || !canAnimatePageChange || isMotionStopped()) return;
      enablePageAnimation(direction);
      window.addEventListener("pagereveal", event => {
         if (event.viewTransition) event.viewTransition.finished.finally(disablePageAnimation);
         else disablePageAnimation();
      }, { once: true });
   }

   function findNeighborLink(direction) {
      const links = [...document.querySelectorAll(".site-menu a")];
      const currentIndex = links.findIndex(link => link.getAttribute("aria-current") === "page");
      return links[currentIndex + (direction === "next" ? 1 : -1)];
   }

   function openPage(link, direction) {
      if (canAnimatePageChange && !isMotionStopped() && storeDirection(direction)) enablePageAnimation(direction);
      location.assign(link.href);
   }

   function nudgePage(direction) {
      if (isMotionStopped()) return;
      const offset = direction === "next" ? boundaryNudgeDistance : -boundaryNudgeDistance;
      document.querySelector("main").animate(
         [{ transform: "none" }, { transform: `translateX(${offset}px)` }, { transform: "none" }],
         { duration: boundaryNudgeDuration, easing: "ease-out" }
      );
   }

   function isPageBusy() {
      const isMenuOpen = !document.getElementById("site-menu").hidden;
      const isZoomed = Math.abs((window.visualViewport?.scale ?? 1) - 1) > zoomTolerance;
      const isWindowOpen = document.body.classList.contains("is-locked");
      return isMenuOpen || isZoomed || isWindowOpen;
   }

   function hasTypedText() {
      return [...document.querySelectorAll(typedFieldSelector)].some(field => field.value.trim());
   }

   function canStartSwipe(event) {
      const [touch] = event.touches;
      const isAwayFromEdges = touch.clientX > screenEdgeWidth && touch.clientX < window.innerWidth - screenEdgeWidth;
      const isSwipeArea = event.target.closest("main") && !event.target.closest(ignoredSelector);
      return event.touches.length === 1 && isAwayFromEdges && isSwipeArea && !isPageBusy();
   }

   function startSwipe(event) {
      const [touch] = event.touches;
      swipeStart = canStartSwipe(event) ? { x: touch.clientX, y: touch.clientY, time: event.timeStamp } : null;
   }

   function readSwipeDirection(event) {
      const [touch] = event.changedTouches;
      const distanceX = touch.clientX - swipeStart.x;
      const distanceY = touch.clientY - swipeStart.y;
      const isLongEnough = Math.abs(distanceX) >= minimumDistance;
      const isHorizontal = Math.abs(distanceX) > Math.abs(distanceY) * horizontalRatio;
      const isQuick = event.timeStamp - swipeStart.time <= maximumDuration;
      if (!isLongEnough || !isHorizontal || !isQuick) return null;
      return distanceX > 0 ? "next" : "previous";
   }

   function finishSwipe(event) {
      if (!swipeStart) return;
      const direction = readSwipeDirection(event);
      swipeStart = null;
      if (!direction || !getSelection().isCollapsed || hasTypedText()) return;
      const link = findNeighborLink(direction);
      if (link) openPage(link, direction);
      else nudgePage(direction);
   }

   function cancelSwipe() {
      swipeStart = null;
   }

   continueAnimationFromPreviousPage();
   window.addEventListener("pageshow", event => {
      if (event.persisted) disablePageAnimation();
   });
   document.addEventListener("touchstart", startSwipe, { passive: true });
   document.addEventListener("touchend", finishSwipe, { passive: true });
   document.addEventListener("touchcancel", cancelSwipe, { passive: true });
})();
