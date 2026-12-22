(function () {
   const prerenderDuration = 6000;
   const container = document.getElementById("contact-map");

   function prerenderMap(map) {
      const mapRect = map.getBoundingClientRect();
      if (mapRect.top < window.innerHeight) return;

      function finishPrerender() {
         map.classList.remove("is-prerendering");
         map.style.removeProperty("transform");
         window.removeEventListener("scroll", finishPrerender);
      }

      map.loading = "eager";
      map.classList.add("is-prerendering");
      map.style.transform = `translateY(${window.innerHeight - mapRect.bottom}px)`;
      window.addEventListener("scroll", finishPrerender, { passive: true });
      setTimeout(finishPrerender, prerenderDuration);
   }

   function prerenderAfterPageLoad() {
      const map = container.querySelector(".map[src]");
      if (!map) return;
      mapObserver.disconnect();
      if (document.readyState === "complete") prerenderMap(map);
      else window.addEventListener("load", () => prerenderMap(map), { once: true });
   }

   const mapObserver = new MutationObserver(prerenderAfterPageLoad);
   mapObserver.observe(container, { childList: true });
   prerenderAfterPageLoad();
})();
