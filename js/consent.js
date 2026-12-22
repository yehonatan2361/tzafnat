(function () {
   const storageKey = "tzafnat-cookie-consent";
   const bannerMarkup = `
      <section class="cookie-banner" aria-label="הודעת עוגיות">
         <p class="cookie-text">אם תאשרו, תוצג באתר מפת Google, ו-Google Analytics ימדוד את השימוש באתר בעזרת עוגיות. Google תוכל להשתמש בנתונים גם לפרסום. <a class="cookie-privacy-link" data-open-privacy>מדיניות פרטיות</a></p>
         <div class="cookie-actions">
            <button class="cookie-accept" type="button">אישור</button>
            <button class="cookie-refuse" type="button">סירוב</button>
         </div>
      </section>`;
   let banner = null;
   let bannerOpener = null;
   let isGranted = false;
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
      bannerElement.querySelector(".cookie-accept").addEventListener("click", () => chooseConsent("granted"));
      bannerElement.querySelector(".cookie-refuse").addEventListener("click", () => chooseConsent("denied"));
      return bannerElement;
   }

   function closeBanner() {
      banner.remove();
      banner = null;
      if (bannerOpener) bannerOpener.focus();
      bannerOpener = null;
   }

   function showBanner(opener = null) {
      if (!banner) {
         banner = createBanner();
         document.body.appendChild(banner);
      }
      bannerOpener = opener;
      if (opener) banner.querySelector(".cookie-accept").focus();
   }

   function grantConsent() {
      siteAnalytics.grantConsent();
      isGranted = true;
      grantedCallbacks.splice(0).forEach(callback => callback());
   }

   function whenGranted(callback) {
      if (isGranted) callback();
      else grantedCallbacks.push(callback);
   }

   function reloadIfRefusedElsewhere(event) {
      if (event.persisted && isGranted && readChoice() === "denied") location.reload();
   }

   function chooseConsent(choice) {
      const hasEarlierConsent = isGranted || readChoice() === "granted";
      saveChoice(choice);
      if (choice === "denied" && hasEarlierConsent) {
         location.reload();
         return;
      }
      closeBanner();
      if (choice === "granted") grantConsent();
   }

   function revealCookieSettings(root = document, getBannerOpener = settingsButton => settingsButton) {
      const settingsButton = root.querySelector("[data-cookie-settings]");
      if (!settingsButton) return;
      settingsButton.hidden = false;
      settingsButton.addEventListener("click", () => showBanner(getBannerOpener(settingsButton)));
   }

   function start() {
      if (!siteConfig.googleAnalyticsId) return;
      revealCookieSettings();
      const choice = readChoice();
      if (choice === "granted") grantConsent();
      else if (choice !== "denied") showBanner();
   }

   window.addEventListener("pageshow", reloadIfRefusedElsewhere);
   window.siteConsent = { revealCookieSettings, whenGranted };
   start();
})();
