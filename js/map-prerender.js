(function () {
   const prerenderDuration = 6000;
   const map = document.querySelector("#contact-map .map");

   function prerenderMap() {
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

   window.addEventListener("load", prerenderMap, { once: true });
})();
