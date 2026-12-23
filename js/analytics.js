(function () {
   const scrollThresholds = [25, 50, 75, 90];
   const reachedScrollThresholds = new Set();
   const eventsWithPageName = ["open_files_click"];
   const deniedConsent = {
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      analytics_storage: "denied"
   };
   const grantedConsent = {
      ad_storage: "granted",
      ad_user_data: "granted",
      ad_personalization: "granted",
      analytics_storage: "granted"
   };
   const disableFlag = `ga-disable-${siteConfig.googleAnalyticsId}`;
   let isConsentGranted = false;
   let isConfigured = false;

   function gtag() {
      window.dataLayer.push(arguments);
   }

   function getPageName() {
      return document.body.dataset.page;
   }

   function getTrafficSource() {
      const utmSource = new URLSearchParams(location.search).get("utm_source");
      if (utmSource) return utmSource;
      const referrerHostname = document.referrer ? new URL(document.referrer).hostname : "";
      return referrerHostname && referrerHostname !== location.hostname ? referrerHostname : "direct";
   }

   function loadGoogleAnalytics() {
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(siteConfig.googleAnalyticsId)}`;
      document.head.appendChild(script);
   }

   function trackEvent(name, parameters = {}) {
      if (!isConsentGranted) return;
      gtag("event", name, parameters);
   }

   function grantConsent() {
      if (isConsentGranted || !siteConfig.googleAnalyticsId) return;
      isConsentGranted = true;
      window[disableFlag] = false;
      if (isConfigured) return;
      isConfigured = true;
      window.dataLayer = window.dataLayer || [];
      gtag("consent", "default", deniedConsent);
      gtag("consent", "update", grantedConsent);
      gtag("js", new Date());
      gtag("config", siteConfig.googleAnalyticsId, { send_page_view: false });
      loadGoogleAnalytics();
      trackEvent("page_view", { page_name: getPageName(), traffic_source: getTrafficSource() });
   }

   function revokeConsent() {
      isConsentGranted = false;
      window[disableFlag] = true;
   }

   function readClickParameters(element) {
      const parameters = {};
      if (element.dataset.trackLocation) parameters.click_location = element.dataset.trackLocation;
      if (element.dataset.trackType) parameters.business_type = element.dataset.trackType;
      if (eventsWithPageName.includes(element.dataset.trackEvent)) parameters.page_name = getPageName();
      return parameters;
   }

   function trackScrollDepth() {
      if (!isConsentGranted) return;
      const scrollableHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollableHeight <= 0) return;
      const percent = (window.scrollY / scrollableHeight) * 100;
      scrollThresholds
         .filter(threshold => percent >= threshold && !reachedScrollThresholds.has(threshold))
         .forEach(threshold => {
            reachedScrollThresholds.add(threshold);
            trackEvent("scroll_depth", { page_name: getPageName(), percent: threshold });
         });
   }

   document.addEventListener("click", event => {
      const element = event.target.closest("[data-track-event]");
      if (element) trackEvent(element.dataset.trackEvent, readClickParameters(element));
   });
   window.addEventListener("scroll", trackScrollDepth, { passive: true });

   window.siteAnalytics = { grantConsent, revokeConsent, trackEvent };
})();
