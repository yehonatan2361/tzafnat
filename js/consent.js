(function () {
   const storageKey = "tzafnat-cookie-consent";
   const continuedUseEvents = ["click", "wheel", "touchmove", "keydown"];
   const scrollKeys = [" ", "PageDown", "PageUp", "End", "Home", "ArrowDown", "ArrowUp"];
   const policyReadingSelector = ".cookie-banner, .statement, [data-open-privacy]";
   const bannerMarkup = `
      <section class="cookie-banner" aria-label="הודעת עוגיות">
         <p class="cookie-text">המשך השימוש באתר מהווה הסכמה לשימוש בעוגיות, בהתאם ל<a class="cookie-privacy-link" data-open-privacy>מדיניות הפרטיות</a>.</p>
         <button class="cookie-accept" type="button">הבנתי</button>
      </section>`;
   const stopMeasurementLabel = "הפסקת המדידה";
   const resumeMeasurementLabel = "הפעלת המדידה מחדש";
   let banner = null;
   let currentChoice = null;
   const grantedCallbacks = [];

   function readChoice() {
      try {
         return localStorage.getItem(storageKey);
      } catch {
         return null;
      }
   }

   function saveChoice(choice) {
      try {
         localStorage.setItem(storageKey, choice);
      } catch {
         return;
      }
   }

   function createBanner() {
      const template = document.createElement("template");
      template.innerHTML = bannerMarkup.trim();
      const bannerElement = template.content.firstElementChild;
      const privacyHref = document.querySelector(".privacy-link").getAttribute("href");
      bannerElement.querySelector(".cookie-privacy-link").setAttribute("href", privacyHref);
      bannerElement.querySelector(".cookie-accept").addEventListener("click", () => {
         chooseConsent("granted");
         closeBanner();
      });
      return bannerElement;
   }

   function showBanner() {
      banner = createBanner();
      document.body.appendChild(banner);
   }

   function closeBanner() {
      banner?.remove();
      banner = null;
   }

   function updateMeasurementLabels() {
      const label = currentChoice === "denied" ? resumeMeasurementLabel : stopMeasurementLabel;
      document.querySelectorAll("[data-measurement-toggle]").forEach(toggle => {
         toggle.textContent = label;
      });
   }

   function applyChoice(choice) {
      currentChoice = choice;
      stopWatchingContinuedUse();
      if (choice === "granted") {
         siteAnalytics.grantConsent();
         grantedCallbacks.splice(0).forEach(callback => callback());
      } else {
         siteAnalytics.revokeConsent();
      }
      updateMeasurementLabels();
   }

   function chooseConsent(choice) {
      saveChoice(choice);
      applyChoice(choice);
   }

   function whenGranted(callback) {
      if (currentChoice === "granted") callback();
      else grantedCallbacks.push(callback);
   }

   function acceptByContinuedUse(event) {
      if (event.target.closest?.(policyReadingSelector)) return;
      if (event.type === "keydown" && (!scrollKeys.includes(event.key) || event.target.matches?.("input, textarea"))) return;
      chooseConsent("granted");
   }

   function watchContinuedUse() {
      continuedUseEvents.forEach(name => document.addEventListener(name, acceptByContinuedUse, { capture: true, passive: true }));
   }

   function stopWatchingContinuedUse() {
      continuedUseEvents.forEach(name => document.removeEventListener(name, acceptByContinuedUse, { capture: true }));
   }

   function revealMeasurementToggle(root = document) {
      const toggle = root.querySelector("[data-measurement-toggle]");
      if (!toggle) return;

      toggle.addEventListener("click", () => {
         chooseConsent(currentChoice === "denied" ? "granted" : "denied");
         closeBanner();
      });
      updateMeasurementLabels();
      toggle.hidden = false;
   }

   function applyChoiceMadeElsewhere(event) {
      const storedChoice = readChoice();
      if (!event.persisted || !storedChoice) return;
      closeBanner();
      if (storedChoice !== currentChoice) applyChoice(storedChoice);
   }

   function askForChoice() {
      showBanner();
      if (document.body.dataset.page !== "privacy") watchContinuedUse();
   }

   function start() {
      if (!siteConfig.googleAnalyticsId) return;
      const storedChoice = readChoice();
      if (storedChoice) applyChoice(storedChoice);
      else askForChoice();
      revealMeasurementToggle();
      window.addEventListener("pageshow", applyChoiceMadeElsewhere);
   }

   window.siteConsent = { revealMeasurementToggle, whenGranted };
   start();
})();
