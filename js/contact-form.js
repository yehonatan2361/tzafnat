function connectContactForm() {
   const form = document.getElementById("contact-form");
   const thanks = document.getElementById("thanks");
   const formStatus = document.getElementById("form-status");
   const submitButton = form.querySelector("[type='submit']");
   const sendTimeoutMilliseconds = 15000;
   const israeliPhonePattern = /^(\+972|0)\d{8,9}$/;
   const emailPattern = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
   const validators = {
      "full-name": input => input.value.trim() ? "" : "נא למלא שם",
      phone: input => israeliPhonePattern.test(input.value.replace(/[\s-]/g, "")) ? "" : "נא למלא מספר טלפון תקין, למשל 050-1234567",
      email: input => emailPattern.test(input.value) ? "" : "נא למלא כתובת אימייל תקינה, למשל name@example.com",
      consent: input => input.checked ? "" : "יש לאשר את מדיניות הפרטיות"
   };

   function validateField(fieldId) {
      const input = document.getElementById(fieldId);
      const message = validators[fieldId](input);
      input.setAttribute("aria-invalid", Boolean(message));
      document.getElementById(`${fieldId}-error`).textContent = message;
      return !message;
   }

   function createContactLink(href, trackEvent) {
      const link = document.createElement("a");
      link.href = href;
      link.dataset.trackEvent = trackEvent;
      link.dataset.trackLocation = "form_message";
      return link;
   }

   function clearStatus() {
      formStatus.textContent = "";
      formStatus.classList.remove("is-error");
   }

   function showNotSentStatus(leadingText) {
      const phoneLink = createContactLink(`tel:${siteConfig.phoneLink}`, "phone_click");
      const phoneNumber = document.createElement("bdi");
      phoneNumber.dir = "ltr";
      phoneNumber.textContent = siteConfig.phoneDisplay;
      phoneLink.append(phoneNumber);
      const emailLink = createContactLink(`mailto:${siteConfig.email}`, "email_click");
      emailLink.textContent = siteConfig.email;
      formStatus.replaceChildren(`${leadingText} אפשר להתקשר ל־`, phoneLink, " או לכתוב ל־", emailLink);
      formStatus.classList.add("is-error");
   }

   function showThanks() {
      clearStatus();
      form.reset();
      form.hidden = true;
      thanks.hidden = false;
      thanks.focus();
      siteAnalytics.trackEvent("form_submit_success");
      form.dispatchEvent(new CustomEvent("contact-form-sent", { bubbles: true }));
   }

   async function sendByEmail() {
      submitButton.disabled = true;
      let isSent = false;
      try {
         const formData = new FormData(form);
         formData.append("access_key", siteConfig.contactForm.emailAccessKey);
         const response = await fetch(siteConfig.contactForm.emailEndpointUrl, {
            method: "POST",
            body: formData,
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout?.(sendTimeoutMilliseconds)
         });
         const result = await response.json().catch(() => null);
         isSent = response.ok && result?.success === true;
      } catch (error) {
         console.error(error);
      } finally {
         submitButton.disabled = false;
      }
      if (isSent) showThanks();
      else showNotSentStatus("הפנייה לא נשלחה.");
   }

   function buildWhatsappText() {
      const data = new FormData(form);
      return [`שם: ${data.get("name")}`, `טלפון: ${data.get("phone")}`, `אימייל: ${data.get("email")}`, `הודעה: ${data.get("message")}`].join("\n");
   }

   function openWhatsapp() {
      const number = siteConfig.contactForm.whatsappNumber.replace(/\D/g, "");
      window.open(`https://wa.me/${number}?text=${encodeURIComponent(buildWhatsappText())}`, "_blank", "noopener");
      formStatus.textContent = "הפנייה מוכנה בוואטסאפ. כדי לשלוח אותה, יש ללחוץ שם על שליחה.";
   }

   function sendEnquiry() {
      const { destination, emailEndpointUrl, emailAccessKey, whatsappNumber } = siteConfig.contactForm;
      if (destination === "email" && emailEndpointUrl && emailAccessKey) return sendByEmail();
      if (destination === "whatsapp" && whatsappNumber) return openWhatsapp();
      showNotSentStatus("הפנייה לא נשלחה: הטופס עדיין לא מחובר.");
   }

   form.addEventListener("input", event => {
      if (event.target.getAttribute("aria-invalid") === "true") validateField(event.target.id);
   });
   form.addEventListener("input", () => siteAnalytics.trackEvent("form_start"), { once: true });
   form.addEventListener("focusin", event => {
      if (event.target.matches("input, textarea")) event.target.scrollIntoView({ block: "nearest" });
   });
   form.addEventListener("submit", event => {
      event.preventDefault();
      clearStatus();
      const invalidFields = Object.keys(validators).filter(fieldId => !validateField(fieldId));
      if (invalidFields.length) return document.getElementById(invalidFields[0]).focus();
      sendEnquiry();
   });
}

if (document.getElementById("contact-form")) connectContactForm();
