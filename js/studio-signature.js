(function () {
   const scriptUrl = document.currentScript.src;
   const gifUrl = new URL("../images/nexa-studio.gif", scriptUrl).href;
   const stillUrl = new URL("../images/nexa-studio-still.jpg", scriptUrl).href;
   const root = document.documentElement;
   const phoneFieldSelector = "main #phone";
   const signaturePhoneNumber = "0123456789";
   const closeAnimationMs = 180;
   const dialogMarkup = `
<dialog class="studio-signature" aria-label="Nexa.studio">
   <div class="studio-signature-stage">
      <button class="close" type="button" autofocus aria-label="סגירה"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
      <a class="studio-signature-link" target="_blank" rel="noopener" aria-label="Nexa.studio – מעבר לאתר, נפתח בכרטיסייה חדשה">
         <span class="studio-signature-wordmark" dir="ltr" aria-hidden="true"><span>Nexa</span><span>.studio</span></span>
      </a>
   </div>
</dialog>`;

   let dialogElement = null;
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

   function openSignature() {
      if (isSignatureOpen()) return;
      const dialog = ensureDialog();
      clearTimeout(closeTimer);
      dialog.classList.remove("is-closing");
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
      dialog.classList.add("is-closing");
      closeTimer = setTimeout(closeSignatureNow, closeAnimationMs);
   }

   function isSignatureShortcut(event) {
      return event.code === "KeyY" && event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey;
   }

   document.addEventListener("keydown", event => {
      if (!isSignatureShortcut(event)) return;
      event.preventDefault();
      if (!event.repeat) openSignature();
   });

   document.addEventListener("input", event => {
      if (event.target.matches(phoneFieldSelector) && event.target.value === signaturePhoneNumber) openSignature();
   });

   document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !isSignatureOpen()) return;
      event.preventDefault();
      event.stopPropagation();
      closeSignature();
   }, true);
})();
