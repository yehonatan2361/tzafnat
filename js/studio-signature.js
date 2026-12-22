(function () {
   const scriptUrl = document.currentScript.src;
   const gifUrl = new URL("../images/nexa-studio.gif", scriptUrl).href;
   const stillUrl = new URL("../images/nexa-studio-still.jpg", scriptUrl).href;
   const root = document.documentElement;
   const formFieldSelector = "input, textarea, select, [contenteditable]";
   const pullBlockerSelector = `.cookie-banner, ${formFieldSelector}`;
   const openWindowSelector = "#site-menu:not([hidden]), #a11y-panel:not([hidden]), .statement:not([hidden])";
   const titleSwipeSelector = "[data-studio-swipe]";
   const closeAnimationMs = 180;
   const pullRules = {
      revealRatio: .06,
      revealDelayMs: 200,
      openRatio: .22,
      scrollQuietMs: 300,
      bottomTolerancePx: 2,
      zoomTolerance: .02,
      moveSlopPx: 10,
      stripMaxHeightPx: 140,
      stripResistanceRatio: .2,
      stripSettleMs: 340,
      stripHandoffMs: 300,
      clickSuppressMs: 450,
      stripFollowRate: .4,
      stripSnapDistancePx: .3,
      titleSwipeDistancePx: 60,
      titleSwipeDirectionRatio: 2
   };
   const stripMarkup = `
<div class="studio-pull" aria-hidden="true">
   <div class="studio-pull-emblem">
      <svg class="studio-pull-ring" viewBox="0 0 72 72">
         <defs>
            <linearGradient id="studio-pull-gradient" x1="0" y1="0" x2="1" y2="1">
               <stop offset="0" stop-color="#B6F24A"/>
               <stop offset="1" stop-color="#4BE38F"/>
            </linearGradient>
         </defs>
         <circle class="studio-pull-track" cx="36" cy="36" r="32"/>
         <circle class="studio-pull-progress" cx="36" cy="36" r="32" pathLength="1"/>
      </svg>
      <span class="studio-pull-disc"><span class="studio-pull-letter">N</span></span>
   </div>
</div>`;
   const dialogMarkup = `
<dialog class="studio-signature" aria-label="Nexa.studio">
   <div class="studio-signature-stage">
      <button class="close" type="button" autofocus aria-label="סגירה"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
      <a class="studio-signature-link" target="_blank" rel="noopener" aria-label="Nexa.studio – מעבר לאתר, נפתח בכרטיסייה חדשה">
         <span class="studio-signature-wordmark" dir="ltr" aria-hidden="true"><span>Nexa</span><span>.studio</span></span>
      </a>
   </div>
</dialog>`;

   let lastScrollTime = -Infinity;
   let gesture = null;
   let titleSwipeStart = null;
   let stripElement = null;
   let dialogElement = null;
   let stripHeight = 0;
   let suppressClicksUntil = 0;
   let stripHideTimer = 0;
   let closeTimer = 0;
   let previousLockState = null;

   function createFromMarkup(markup) {
      const template = document.createElement("template");
      template.innerHTML = markup.trim();
      return template.content.firstElementChild;
   }

   function isMotionReduced() {
      return matchMedia("(prefers-reduced-motion: reduce)").matches || root.classList.contains("a11y-motion");
   }

   function isSignatureOpen() {
      return Boolean(dialogElement && dialogElement.open);
   }

   function isPageAtBottom() {
      return window.innerHeight + window.scrollY >= root.scrollHeight - pullRules.bottomTolerancePx;
   }

   function isPageZoomed() {
      const scale = window.visualViewport ? window.visualViewport.scale : 1;
      return Math.abs(scale - 1) > pullRules.zoomTolerance;
   }

   function hasFocusedFormField() {
      return Boolean(document.activeElement && document.activeElement.matches(formFieldSelector));
   }

   function hasSelectedText() {
      return !window.getSelection().isCollapsed;
   }

   function canArmPull(event) {
      return isPageAtBottom()
         && performance.now() - lastScrollTime >= pullRules.scrollQuietMs
         && !isPageZoomed()
         && !isSignatureOpen()
         && !document.querySelector(openWindowSelector)
         && !event.target.closest(pullBlockerSelector)
         && !hasFocusedFormField()
         && !hasSelectedText();
   }

   function ensureStrip() {
      if (!stripElement) {
         stripElement = createFromMarkup(stripMarkup);
         document.body.append(stripElement);
      }
      return stripElement;
   }

   function setStripHeight(pixels) {
      stripHeight = pixels;
      ensureStrip().style.setProperty("--studio-pull-height", `${pixels.toFixed(1)}px`);
   }

   function setStripProgress(progress) {
      const strip = ensureStrip();
      strip.style.setProperty("--studio-pull-progress", progress.toFixed(3));
      strip.classList.toggle("is-ready", progress >= 1);
   }

   function scheduleStripReset(delayMs) {
      clearTimeout(stripHideTimer);
      stripHideTimer = setTimeout(resetStrip, delayMs);
   }

   function resetStrip() {
      clearTimeout(stripHideTimer);
      stripHeight = 0;
      if (!stripElement) return;
      stripElement.classList.remove("is-active", "is-settling", "is-handoff", "is-ready");
      stripElement.style.removeProperty("--studio-pull-height");
      stripElement.style.removeProperty("--studio-pull-progress");
   }

   function settleStrip() {
      if (!stripElement || !stripElement.classList.contains("is-active")) return;
      stripElement.classList.add("is-settling");
      setStripHeight(0);
      scheduleStripReset(isMotionReduced() ? 0 : pullRules.stripSettleMs);
   }

   function handOffStrip() {
      if (!stripElement || !stripElement.classList.contains("is-active")) return;
      stripElement.classList.add("is-handoff");
      scheduleStripReset(isMotionReduced() ? 0 : pullRules.stripHandoffMs);
   }

   function resistedStripHeight(distance, viewportHeight) {
      const revealedDistance = Math.max(0, distance - viewportHeight * pullRules.revealRatio);
      const resistanceScale = viewportHeight * pullRules.stripResistanceRatio;
      return pullRules.stripMaxHeightPx * (1 - Math.exp(-revealedDistance / resistanceScale));
   }

   function calculatePullProgress(pull) {
      return Math.min(pull.distance / (pull.viewportHeight * pullRules.openRatio), 1);
   }

   function renderPull(now) {
      const pull = gesture;
      if (!pull || pull.isCancelled) return;
      const isRevealing = pull.distance >= pull.viewportHeight * pullRules.revealRatio
         && now - pull.startTime >= pullRules.revealDelayMs;
      if (isRevealing && !pull.isRevealed) {
         pull.isRevealed = true;
         resetStrip();
         ensureStrip().classList.add("is-active");
      }
      if (pull.isRevealed) {
         const targetHeight = resistedStripHeight(pull.distance, pull.viewportHeight);
         const followRate = isMotionReduced() ? 1 : pullRules.stripFollowRate;
         const nextHeight = stripHeight + (targetHeight - stripHeight) * followRate;
         setStripHeight(Math.abs(targetHeight - nextHeight) < pullRules.stripSnapDistancePx ? targetHeight : nextHeight);
         setStripProgress(calculatePullProgress(pull));
      }
      pull.frameId = requestAnimationFrame(renderPull);
   }

   function stopPullRendering(pull) {
      cancelAnimationFrame(pull.frameId);
      root.classList.remove("is-studio-pulling");
   }

   function beginPull(event) {
      abortPull();
      if (!canArmPull(event)) return;
      const touch = event.touches[0];
      resetStrip();
      root.classList.add("is-studio-pulling");
      gesture = {
         startX: touch.clientX,
         startY: touch.clientY,
         startTime: performance.now(),
         viewportHeight: window.innerHeight,
         distance: 0,
         travel: 0,
         isCancelled: false,
         isRevealed: false,
         frameId: 0
      };
      gesture.frameId = requestAnimationFrame(renderPull);
   }

   function movePull(touch) {
      const pull = gesture;
      if (!pull || pull.isCancelled) return;
      const rise = pull.startY - touch.clientY;
      const sideways = Math.abs(touch.clientX - pull.startX);
      pull.travel = Math.max(pull.travel, Math.hypot(sideways, rise));
      const isMostlyHorizontal = pull.travel > pullRules.moveSlopPx && sideways > Math.abs(rise);
      if (isMostlyHorizontal || !isPageAtBottom()) {
         cancelPull();
         return;
      }
      pull.distance = Math.max(0, rise);
   }

   function cancelPull() {
      const pull = gesture;
      if (!pull || pull.isCancelled) return;
      pull.isCancelled = true;
      stopPullRendering(pull);
      settleStrip();
   }

   function abortPull() {
      cancelPull();
      gesture = null;
   }

   function endPull() {
      const pull = gesture;
      if (!pull) return;
      gesture = null;
      stopPullRendering(pull);
      if (pull.travel > pullRules.moveSlopPx) {
         suppressClicksUntil = performance.now() + pullRules.clickSuppressMs;
      }
      if (pull.isCancelled) return;
      if (calculatePullProgress(pull) >= 1) {
         handOffStrip();
         openSignature(true);
         return;
      }
      settleStrip();
   }

   function canStartTitleSwipe(event) {
      return Boolean(event.target.closest(titleSwipeSelector))
         && !isPageZoomed()
         && !isSignatureOpen()
         && !document.querySelector(openWindowSelector)
         && !hasSelectedText();
   }

   function beginTitleSwipe(event) {
      const touch = event.touches[0];
      titleSwipeStart = canStartTitleSwipe(event) ? { x: touch.clientX, y: touch.clientY } : null;
   }

   function abortTitleSwipe() {
      titleSwipeStart = null;
   }

   function endTitleSwipe(touch) {
      const start = titleSwipeStart;
      titleSwipeStart = null;
      if (!start) return;
      const sideways = Math.abs(touch.clientX - start.x);
      const vertical = Math.abs(touch.clientY - start.y);
      if (sideways < pullRules.titleSwipeDistancePx || sideways < vertical * pullRules.titleSwipeDirectionRatio) return;
      suppressClicksUntil = performance.now() + pullRules.clickSuppressMs;
      openSignature(false);
   }

   function createDialog() {
      const dialog = createFromMarkup(dialogMarkup);
      const studioLink = document.querySelector(".studio-link");
      if (studioLink) dialog.querySelector(".studio-signature-link").href = studioLink.href;
      dialog.addEventListener("pointerdown", event => event.stopPropagation());
      dialog.addEventListener("click", event => {
         event.stopPropagation();
         if (!event.target.closest(".studio-signature-link")) closeSignature();
      });
      dialog.addEventListener("close", releaseSignature);
      document.body.append(dialog);
      return dialog;
   }

   function ensureDialog() {
      if (!dialogElement) dialogElement = createDialog();
      return dialogElement;
   }

   function showSignatureImage(dialog) {
      const stage = dialog.querySelector(".studio-signature-stage");
      const image = document.createElement("img");
      image.className = "studio-signature-image";
      image.alt = "";
      image.decoding = "async";
      image.addEventListener("load", () => {
         if (!image.isConnected) return;
         stage.classList.remove("is-loading");
         stage.classList.add("is-loaded");
      });
      image.addEventListener("error", () => {
         if (image.isConnected) stage.classList.remove("is-loading");
      });
      dialog.querySelector(".studio-signature-image")?.remove();
      stage.classList.remove("is-loaded");
      stage.classList.add("is-loading");
      image.src = isMotionReduced() ? stillUrl : gifUrl;
      dialog.querySelector(".studio-signature-link").append(image);
   }

   function openSignature(isFromPull) {
      if (isSignatureOpen()) return;
      const dialog = ensureDialog();
      clearTimeout(closeTimer);
      dialog.classList.remove("is-closing");
      dialog.classList.toggle("is-from-pull", isFromPull);
      showSignatureImage(dialog);
      if (previousLockState === null) previousLockState = document.body.classList.contains("is-locked");
      document.body.classList.add("is-locked");
      dialog.showModal();
   }

   function releaseSignature() {
      if (dialogElement.open || previousLockState === null) return;
      dialogElement.querySelector(".studio-signature-image")?.remove();
      document.body.classList.toggle("is-locked", previousLockState);
      previousLockState = null;
   }

   function closeSignatureNow() {
      dialogElement.close();
      releaseSignature();
   }

   function closeSignature() {
      const dialog = dialogElement;
      if (!isSignatureOpen() || dialog.classList.contains("is-closing")) return;
      if (isMotionReduced()) {
         closeSignatureNow();
         return;
      }
      dialog.classList.remove("is-from-pull");
      dialog.classList.add("is-closing");
      closeTimer = setTimeout(closeSignatureNow, closeAnimationMs);
   }

   function isSignatureShortcut(event) {
      return event.code === "KeyY" && event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey;
   }

   document.addEventListener("keydown", event => {
      if (!isSignatureShortcut(event)) return;
      event.preventDefault();
      if (!event.repeat) openSignature(false);
   });

   document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !isSignatureOpen()) return;
      event.preventDefault();
      event.stopPropagation();
      closeSignature();
   }, true);

   window.addEventListener("scroll", () => {
      lastScrollTime = performance.now();
   }, { passive: true });

   document.addEventListener("touchstart", event => {
      if (!event.touches) return;
      if (event.touches.length === 1) {
         beginPull(event);
         beginTitleSwipe(event);
      } else {
         abortPull();
         abortTitleSwipe();
      }
   }, { passive: true });

   document.addEventListener("touchmove", event => {
      if (!event.touches) return;
      if (event.touches.length === 1) movePull(event.touches[0]);
      else abortPull();
   }, { passive: true });

   document.addEventListener("touchend", event => {
      if (!event.touches || event.touches.length > 0) return;
      endPull();
      endTitleSwipe(event.changedTouches[0]);
   }, { passive: true });

   document.addEventListener("touchcancel", () => {
      abortPull();
      abortTitleSwipe();
   }, { passive: true });

   document.addEventListener("click", event => {
      if (performance.now() >= suppressClicksUntil) return;
      event.preventDefault();
      event.stopImmediatePropagation();
   }, true);
})();
