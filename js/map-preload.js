(function () {
   const preloadDuration = 15000;
   const mapPage = "contact.html";

   async function readMapAddress() {
      const response = await fetch(mapPage);
      if (!response.ok) return null;
      const contactPage = new DOMParser().parseFromString(await response.text(), "text/html");
      const template = contactPage.getElementById("contact-map-template");
      return template?.content.querySelector("iframe")?.getAttribute("src") ?? null;
   }

   function createHiddenMap(address) {
      const map = document.createElement("iframe");
      map.className = "map-preload";
      map.title = "טעינה מוקדמת של המפה";
      map.tabIndex = -1;
      map.inert = true;
      map.setAttribute("aria-hidden", "true");
      map.src = address;
      return map;
   }

   async function preloadMap() {
      const address = await readMapAddress().catch(() => null);
      if (!address) return;
      const map = createHiddenMap(address);
      document.body.appendChild(map);
      setTimeout(() => map.remove(), preloadDuration);
   }

   function preloadAfterPageLoad() {
      if (document.readyState === "complete") preloadMap();
      else window.addEventListener("load", preloadMap, { once: true });
   }

   siteConsent.whenGranted(preloadAfterPageLoad);
})();
