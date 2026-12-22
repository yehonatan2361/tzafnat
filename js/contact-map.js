(function () {
   const container = document.getElementById("contact-map");
   const template = document.getElementById("contact-map-template");

   function showMap() {
      const hasMapFocus = container.contains(document.activeElement);
      container.replaceChildren(template.content.cloneNode(true));
      if (hasMapFocus) container.focus();
   }

   siteConsent.whenGranted(showMap);
})();
