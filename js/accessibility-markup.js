(function () {
   const accessibilityIcon = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="4" r="2.2"/><path d="M4 7.6c2.6.7 5.3 1 8 1s5.4-.3 8-1l.5 1.9c-2 .6-4.1.9-6.2 1.1v3.6l2.1 6.9-1.9.6-2.5-6.3-2.5 6.3-1.9-.6 2.1-6.9v-3.6c-2.1-.2-4.2-.5-6.2-1.1z"/></svg>`;
   const buttonMarkup = `<button class="a11y-button" type="button" aria-label="תפריט נגישות" aria-expanded="false" aria-controls="a11y-panel">${accessibilityIcon}</button>`;
   const interfaceMarkup = `
<aside class="a11y-panel" id="a11y-panel" role="dialog" aria-labelledby="a11y-title" hidden>
   <div class="panel-head">
      <h2 id="a11y-title">${accessibilityIcon}נגישות</h2>
      <button class="close" type="button" aria-label="סגירת תפריט הנגישות"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
   </div>
   <div class="a11y-options">
      <div class="text-size">
         <button type="button" data-step="-1" aria-label="הקטנת טקסט">א-</button>
         <span aria-live="polite">גודל טקסט: <b id="text-size-label">רגיל</b></span>
         <button type="button" data-step="1" aria-label="הגדלת טקסט">א+</button>
      </div>
      <button type="button" data-option="contrast"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 000-18z" fill="currentColor"/></svg>ניגודיות גבוהה</button>
      <button type="button" data-option="gray"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3v18M12 12h9"/></svg>גווני אפור</button>
      <button type="button" data-option="links"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 006 0l4-4a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-4 4a4 4 0 006 6l1-1"/></svg>הדגשת קישורים</button>
      <button type="button" data-option="font"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20l7-16 7 16M8 14h8"/></svg>גופן קריא</button>
      <button type="button" data-option="motion"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14M15 5v14" stroke-width="4"/></svg>עצירת אנימציות</button>
      <button type="button" data-option="focus"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v16H4z" stroke-dasharray="3 3"/><path d="M9 9h6v6H9z"/></svg>הדגשת פוקוס</button>
      <button type="button" data-option="cursor"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3v16l4-4 3 6 2-1-3-6h6z" fill="currentColor"/></svg>סמן עכבר גדול</button>
   </div>
   <div class="panel-foot">
      <button class="reset" type="button">איפוס הגדרות נגישות</button>
      <button class="text-link" type="button" id="open-statement">הצהרת נגישות</button>
   </div>
</aside>

<div class="statement tz" id="statement" hidden>
   <div class="statement-box" role="dialog" aria-modal="true" aria-labelledby="statement-title">
      <div class="statement-head">
         <h2 id="statement-title">הצהרת נגישות</h2>
         <button class="close" type="button" aria-label="סגירת הצהרת הנגישות"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
      </div>
      <div class="statement-body" tabindex="0">
         <p>אנו רואים חשיבות רבה במתן שירות שוויוני לכלל הלקוחות, ופועלים כדי שהאתר יהיה נגיש לאנשים עם מוגבלות.</p>
         <h3>רמת הנגישות</h3>
         <p>האתר הונגש בהתאם לתקנות שוויון זכויות לאנשים עם מוגבלות (התאמות נגישות לשירות), התשע״ג–2013, ולתקן הישראלי ת״י 5568 ברמה AA.</p>
         <h3>התאמות שבוצעו באתר</h3>
         <ul>
            <li>ניווט מלא באמצעות המקלדת, עם סימון ברור של הרכיב הנבחר.</li>
            <li>תמיכה בקוראי מסך: מבנה כותרות תקין, תוויות לשדות הטופס ותיאור טקסטואלי לאייקונים.</li>
            <li>ניגודיות צבעים מתאימה והתאמה מלאה לטלפון.</li>
            <li>תפריט נגישות, שנפתח מהכפתור העגול בראש העמוד: הגדלת טקסט, ניגודיות גבוהה, גווני אפור, הדגשת קישורים, גופן קריא, עצירת אנימציות, הדגשת פוקוס וסמן עכבר גדול.</li>
         </ul>
         <h3>רכיבים חיצוניים</h3>
         <p>המפה בעמוד יצירת הקשר מוטמעת משירות Google Maps, ונגישותה תלויה בשירות זה.</p>
         <h3>נתקלתם בבעיה?</h3>
         <p>אם נתקלתם בקושי בגלישה באתר, נשמח לשמוע ולתקן.</p>
         <ul class="statement-contact">
            <li><b>איש קשר לנושא נגישות:</b> צפנת דוכן</li>
            <li><b>טלפון:</b> <a data-contact="phone" data-track-event="phone_click" data-track-location="accessibility_statement"><bdi dir="ltr"></bdi></a></li>
            <li><b>אימייל:</b> <a data-contact="email" data-track-event="email_click" data-track-location="accessibility_statement"></a></li>
         </ul>
         <p class="statement-note">ההצהרה עודכנה לאחרונה בתאריך 21.12.2026.</p>
      </div>
   </div>
</div>`;

   const find = (selector, root = document) => root.querySelector(selector);
   const findAll = (selector, root = document) => [...root.querySelectorAll(selector)];

   function parseMarkup(markup) {
      const template = document.createElement("template");
      template.innerHTML = markup.trim();
      return template.content;
   }

   const button = parseMarkup(buttonMarkup).firstElementChild;
   find(".header-inner").prepend(button);
   document.body.append(parseMarkup(interfaceMarkup));

   const statement = find("#statement");

   function setInert(selector, isInert) {
      findAll(selector).forEach(element => { element.inert = isInert; });
   }

   function fillContactDetails() {
      const phoneLink = find("[data-contact='phone']", statement);
      phoneLink.href = `tel:${siteConfig.phoneLink}`;
      find("bdi", phoneLink).textContent = siteConfig.phoneDisplay;
      const emailLink = find("[data-contact='email']", statement);
      emailLink.href = `mailto:${siteConfig.email}`;
      emailLink.textContent = siteConfig.email;
   }

   fillContactDetails();

   window.accessibilityInterface = {
      button,
      panel: find("#a11y-panel"),
      statement,
      find,
      findAll,
      setInert
   };
})();
