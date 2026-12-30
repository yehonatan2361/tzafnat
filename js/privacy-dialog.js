(function () {
   if (location.protocol === "file:" || document.body.dataset.page === "privacy") return;

   const privacyInertSelector = ".skip-link, main, .site-footer, .cookie-banner";
   const fetchTimeoutMilliseconds = 10000;
   const loadingText = "טוען…";
   const loadFailureText = "לא הצלחנו לטעון את מדיניות הפרטיות.";
   const newTabLinkText = "פתיחת מדיניות הפרטיות בכרטיסייה חדשה";
   const loadingAnnouncement = "טוען את מדיניות הפרטיות";
   const loadedAnnouncement = "מדיניות הפרטיות נטענה";
   const failureAnnouncement = "לא הצלחנו לטעון את מדיניות הפרטיות";
   const dialogMarkup = `
<div class="statement tz" hidden>
   <div class="statement-box" id="privacy-dialog" role="dialog" aria-modal="true" aria-labelledby="privacy-title">
      <div class="statement-head">
         <h2 id="privacy-title">מדיניות פרטיות</h2>
         <button class="close" type="button" aria-label="סגירת מדיניות הפרטיות"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
      </div>
      <div class="statement-body" tabindex="0"></div>
      <div class="statement-announcer" role="status"></div>
   </div>
</div>`;
   const { find, setInert } = accessibilityInterface;

   const template = document.createElement("template");
   template.innerHTML = dialogMarkup.trim();
   const dialog = template.content.firstElementChild;
   document.body.append(dialog);

   const closeButton = find(".close", dialog);
   const body = find(".statement-body", dialog);
   const announcer = find(".statement-announcer", dialog);
   let policyNodes = null;
   let opener = null;
   let latestOpenId = 0;

   function announce(message) {
      announcer.textContent = message;
   }

   function setDialogOpen(isOpen) {
      if (!isOpen) announce("");
      dialog.hidden = !isOpen;
      const openContactDialog = find(".contact-dialog:not([hidden])");
      if (openContactDialog) {
         openContactDialog.inert = isOpen;
         return;
      }
      document.body.classList.toggle("is-locked", isOpen);
      setInert(privacyInertSelector, isOpen);
   }

   function closeDialog(shouldRestoreFocus = true) {
      if (dialog.hidden) return;
      setDialogOpen(false);
      if (!shouldRestoreFocus) return;
      const isOpenerVisible = opener.getClientRects().length > 0;
      const fallbackTarget = find(".contact-dialog:not([hidden]) #thanks") ?? find(".privacy-link");
      (isOpenerVisible ? opener : fallbackTarget).focus();
   }

   function turnHeadingsIntoSubheadings(policyDocument) {
      policyDocument.querySelectorAll(".prose h2").forEach(heading => {
         const subheading = policyDocument.createElement("h3");
         subheading.append(...heading.childNodes);
         heading.replaceWith(subheading);
      });
   }

   async function loadPolicyNodes(href) {
      if (policyNodes) return policyNodes;
      const response = await fetch(href, { signal: AbortSignal.timeout?.(fetchTimeoutMilliseconds) });
      if (!response.ok) throw new Error(`Privacy policy request failed with status ${response.status}`);
      const policyDocument = new DOMParser().parseFromString(await response.text(), "text/html");
      const prose = find(".prose", policyDocument);
      if (!prose) throw new Error("Privacy policy page has no .prose block");
      turnHeadingsIntoSubheadings(policyDocument);
      policyNodes = [...prose.children];
      return policyNodes;
   }

   function showPolicy(nodes) {
      body.replaceChildren(...nodes.map(node => document.importNode(node, true)));
      if (siteConfig.googleAnalyticsId) siteConsent.revealMeasurementToggle(body);
   }

   function showState(...stateNodes) {
      const state = document.createElement("div");
      state.className = "statement-state";
      state.append(...stateNodes);
      body.replaceChildren(state);
   }

   function createParagraph(text) {
      const paragraph = document.createElement("p");
      paragraph.textContent = text;
      return paragraph;
   }

   function showLoadFailure(href) {
      const newTabLink = document.createElement("a");
      newTabLink.href = href;
      newTabLink.target = "_blank";
      newTabLink.rel = "noopener";
      newTabLink.textContent = newTabLinkText;
      showState(createParagraph(loadFailureText), newTabLink);
   }

   function isStaleOpen(openId) {
      return dialog.hidden || openId !== latestOpenId;
   }

   async function openFrom(link) {
      opener = link;
      latestOpenId += 1;
      const openId = latestOpenId;
      showState(createParagraph(loadingText));
      setDialogOpen(true);
      closeButton.focus();
      announce(loadingAnnouncement);
      let nodes;
      try {
         nodes = await loadPolicyNodes(link.href);
      } catch (error) {
         console.error(error);
         if (isStaleOpen(openId)) return;
         if (link.closest("form")) {
            showLoadFailure(link.href);
            announce(failureAnnouncement);
            return;
         }
         closeDialog(false);
         location.href = link.href;
         return;
      }
      if (isStaleOpen(openId)) return;
      showPolicy(nodes);
      announce(loadedAnnouncement);
   }

   document.addEventListener("click", event => {
      const link = event.target.closest("a[data-open-privacy]");
      const isModifiedClick = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
      if (!link || event.defaultPrevented || event.button !== 0 || isModifiedClick) return;
      event.preventDefault();
      openFrom(link);
   });

   document.addEventListener("click", event => {
      if (event.target.closest(".a11y-button")) closeDialog(false);
   }, true);

   closeButton.addEventListener("click", () => closeDialog());
   dialog.addEventListener("click", event => {
      if (event.target === dialog) closeDialog();
   });

   document.addEventListener("keydown", event => {
      if (event.key !== "Escape" || event.defaultPrevented || dialog.hidden) return;
      event.preventDefault();
      closeDialog();
   });
})();
