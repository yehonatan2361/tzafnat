(function () {
   const statementInertSelector = ".skip-link, main, .site-footer, .cookie-banner";
   const { statement, panel, find, setInert } = accessibilityInterface;
   const { hidePanel, focusPanelOpener } = accessibilityOptions;
   let statementOpener = null;

   function setStatementOpen(isOpen) {
      statement.hidden = !isOpen;
      document.body.classList.toggle("is-locked", isOpen);
      setInert(statementInertSelector, isOpen);
   }

   function openStatement(opener) {
      statementOpener = opener;
      hidePanel();
      setStatementOpen(true);
      find(".close", statement).focus();
   }

   function closeStatement() {
      setStatementOpen(false);
      if (panel.contains(statementOpener)) focusPanelOpener();
      else statementOpener.focus();
   }

   find(".close", statement).addEventListener("click", closeStatement);
   statement.addEventListener("click", event => {
      if (event.target === statement) closeStatement();
   });

   document.addEventListener("click", event => {
      const opener = event.target.closest("#open-statement, [data-open-statement]");
      if (opener) openStatement(opener);
   });

   document.addEventListener("click", event => {
      if (event.target.closest(".a11y-button") && !statement.hidden) setStatementOpen(false);
   }, true);

   document.addEventListener("keydown", event => {
      if (event.key === "Escape" && !event.defaultPrevented && !statement.hidden) closeStatement();
   });
})();
