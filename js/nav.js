(function () {
   const header = document.querySelector(".site-header");
   const contactBar = document.querySelector(".contact-bar");
   const menuToggle = document.querySelector(".menu-toggle");
   const menu = document.getElementById("site-menu");

   function setBarHeight(propertyName, bar) {
      document.documentElement.style.setProperty(propertyName, `${bar.offsetHeight}px`);
   }

   function updateBarHeights() {
      setBarHeight("--header-height", header);
      setBarHeight("--contact-bar-height", contactBar);
   }

   function setMenuOpen(isOpen) {
      menu.hidden = !isOpen;
      menuToggle.setAttribute("aria-expanded", isOpen);
   }

   updateBarHeights();
   window.addEventListener("resize", updateBarHeights);
   document.fonts?.ready.then(updateBarHeights);
   if ("ResizeObserver" in window) {
      const barObserver = new ResizeObserver(updateBarHeights);
      barObserver.observe(header, { box: "border-box" });
      barObserver.observe(contactBar, { box: "border-box" });
   }

   menuToggle.addEventListener("click", () => {
      const shouldOpen = menu.hidden;
      setMenuOpen(shouldOpen);
      if (shouldOpen) siteAnalytics.trackEvent("menu_open");
   });

   menu.addEventListener("click", event => {
      if (event.target.closest("a")) setMenuOpen(false);
   });

   document.addEventListener("click", event => {
      if (!event.target.closest(".menu-toggle, .site-menu")) setMenuOpen(false);
   });

   document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || menu.hidden) return;
      event.preventDefault();
      setMenuOpen(false);
      menuToggle.focus();
   });
})();
