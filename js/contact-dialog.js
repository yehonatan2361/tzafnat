(function () {
   if (location.protocol === "file:") return;

   const contactInertSelector = ".skip-link, main, .site-footer, .cookie-banner";
   const fetchTimeoutMilliseconds = 5000;
   const thanksDurationMilliseconds = 2000;
   const sentAnnouncement = "הפנייה נשלחה, ונחזור אליכם בהקדם.";
   const dialogMarkup = `
<div class="statement contact-dialog tz" hidden>
   <div class="statement-box" id="contact-dialog" role="dialog" aria-modal="true" aria-labelledby="contact-dialog-title">
      <div class="statement-head">
         <h2 id="contact-dialog-title">פתיחת תיקים חינם</h2>
         <button class="close" type="button" aria-label="סגירת חלון פתיחת תיקים"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
      </div>
      <div class="statement-body"></div>
   </div>
</div>
<div class="statement-announcer" role="status"></div>`;
   const { find, setInert } = accessibilityInterface;

   const template = document.createElement("template");
   template.innerHTML = dialogMarkup.trim();
   const dialog = find(".contact-dialog", template.content);
   const announcer = find(".statement-announcer", template.content);
   find(".site-footer").after(template.content);

   const opener = find("[data-open-contact]");
   const closeButton = find(".close", dialog);
   const body = find(".statement-body", dialog);
   let formNodesRequest = null;
   let returnTimer = null;

   async function fetchFormNodes() {
      const response = await fetch(opener.href, { signal: AbortSignal.timeout?.(fetchTimeoutMilliseconds) });
      if (!response.ok) throw new Error(`Contact page request failed with status ${response.status}`);
      const contactPage = new DOMParser().parseFromString(await response.text(), "text/html");
      const form = find("#contact-form", contactPage);
      const thanks = find("#thanks", contactPage);
      if (!form || !thanks) throw new Error("Contact page has no form or thanks block");
      find(".promises", form)?.remove();
      return [form, thanks];
   }

   function loadFormNodes() {
      formNodesRequest ??= fetchFormNodes().catch(error => {
         formNodesRequest = null;
         throw error;
      });
      return formNodesRequest;
   }

   function preloadFormNodes() {
      loadFormNodes().catch(console.error);
   }

   function isEnquirySent() {
      return find("#thanks", body)?.hidden === false;
   }

   function setDialogOpen(isOpen) {
      dialog.hidden = !isOpen;
      document.body.classList.toggle("is-locked", isOpen);
      setInert(contactInertSelector, isOpen);
   }

   function closeDialog(shouldRestoreFocus = true) {
      if (dialog.hidden) return;
      clearTimeout(returnTimer);
      setDialogOpen(false);
      if (isEnquirySent()) body.replaceChildren();
      if (shouldRestoreFocus) opener.focus({ preventScroll: true });
   }

   function returnToPage() {
      if (dialog.inert) return scheduleReturn();
      closeDialog();
      announcer.textContent = sentAnnouncement;
   }

   function scheduleReturn() {
      clearTimeout(returnTimer);
      returnTimer = setTimeout(returnToPage, thanksDurationMilliseconds);
   }

   function renderForm(nodes) {
      body.replaceChildren(...nodes.map(node => document.importNode(node, true)));
      connectContactForm();
   }

   async function openDialog() {
      let nodes;
      try {
         nodes = await loadFormNodes();
      } catch (error) {
         console.error(error);
         location.href = opener.href;
         return;
      }
      if (!dialog.hidden || document.body.classList.contains("is-locked")) return;
      announcer.textContent = "";
      if (!body.hasChildNodes()) renderForm(nodes);
      setDialogOpen(true);
      closeButton.focus();
      if (isEnquirySent()) scheduleReturn();
   }

   opener.addEventListener("click", event => {
      const isModifiedClick = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
      if (event.button !== 0 || isModifiedClick) return;
      event.preventDefault();
      openDialog();
   });

   dialog.addEventListener("contact-form-sent", () => {
      if (!dialog.hidden) scheduleReturn();
   });

   document.addEventListener("click", event => {
      if (event.target.closest(".a11y-button")) closeDialog(false);
   }, true);

   closeButton.addEventListener("click", () => closeDialog());
   dialog.addEventListener("click", event => {
      if (event.target === dialog) closeDialog();
   });

   document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !event.defaultPrevented) closeDialog();
   });

   if (document.readyState === "complete") preloadFormNodes();
   else window.addEventListener("load", preloadFormNodes, { once: true });
})();
