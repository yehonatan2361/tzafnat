export const expectedSeoTexts = {
   home: {
      title: "צפנת דוכן – יועצת מס ומנהלת חשבונות",
      description: "שירותי הנהלת חשבונות לחברות, עוסקים מורשים ופטורים, ע״י יועצת מס וחשבת שכר, דייקנית ומסודרת. שירות דיגיטלי חדשני ומתקדם, שליחת מסמכים מכל מקום דרך הוואטסאפ והמייל. אלווה אתכם להתנהלות קלה בתחילת דרככם העסקית וגם אחרי. אני מביאה איתי את הרצון העז לעשות כל דבר הכי טוב שאפשר – הפרפקציוניזם שלי לטובת העסק שלכם. העסק שלכם = האחריות שלי"
   },
   services: {
      title: "הנהלת חשבונות לחברות, עוסק מורשה ועוסק פטור | צפנת דוכן",
      description: "ליווי מקצועי בהנהלת חשבונות לכל סוג עסק: חברה, עוסק מורשה ועוסק פטור. ניסיון של מעל 20 שנה."
   },
   contact: {
      title: "פתיחת תיקים חינם – מס הכנסה, מע״מ וביטוח לאומי | צפנת דוכן",
      description: "פתיחת תיקים חינם ללקוחות חדשים. השאירו פרטים – הצעת מחיר ללא התחייבות ומענה מהיר תוך 24 שעות."
   },
   faq: {
      title: "שאלות נפוצות: עוסק פטור, עוסק מורשה ודוחות | צפנת דוכן",
      description: "מה ההבדל בין עוסק פטור לעוסק מורשה, איך מתנהל השירות מרחוק, ועוד."
   }
};

export const expectedCanonicalPaths = {
   home: "/",
   services: "/services",
   contact: "/contact",
   faq: "/faq",
   privacy: "/privacy"
};

export function buildExpectedStructuredData(origin) {
   return {
      "@context": "https://schema.org",
      "@type": "AccountingService",
      name: "צפנת דוכן – יועצת מס",
      telephone: "+972-50-885-8483",
      email: "tzafnatduchan@gmail.com",
      url: `${origin}/`,
      address: {
         "@type": "PostalAddress",
         streetAddress: "אברהם שטרן 39",
         addressLocality: "ירושלים",
         addressCountry: "IL"
      },
      openingHoursSpecification: [
         {
            "@type": "OpeningHoursSpecification",
            dayOfWeek: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"],
            opens: "09:00",
            closes: "17:00"
         }
      ],
      areaServed: "IL"
   };
}

export const expectedRobotsLines = ["User-agent: *", "Allow: /"];

export const expectedAccessibilityScriptNames = [
   "accessibility-markup.js",
   "accessibility-options.js",
   "accessibility-statement.js"
];

export const expectedPageStylesheetNames = {
   home: ["home.css", "contact.css", "contact-dialog.css", "page-swipe.css"],
   services: ["services.css", "page-swipe.css"],
   contact: ["contact.css", "page-swipe.css"],
   faq: ["faq.css", "page-swipe.css"],
   privacy: ["privacy.css"],
   notFound: ["privacy.css"]
};

export function buildExpectedStylesheetHrefs(pageKey) {
   const prefix = pageKey === "notFound" ? "/css/" : "css/";
   const ownFiles = expectedPageStylesheetNames[pageKey];
   return ["base.css", "layout.css", "hero.css", ...(ownFiles ?? []), "accessibility.css", "studio-signature.css"].map(fileName => `${prefix}${fileName}`);
}

export function buildExpectedScriptPrefix(pageKey) {
   return pageKey === "notFound" ? "/js/" : "js/";
}

export const expectedPrivacyScriptName = "privacy-dialog.js";

export const expectedIconLinks = {
   svg: { relation: "icon", type: "image/svg+xml", fileName: "favicon.svg" },
   apple: { relation: "apple-touch-icon", fileName: "apple-touch-icon.png" }
};

export const expectedFormSubject = "פנייה חדשה מהאתר";

export const expectedContactFormOrder = [
   "#full-name",
   "#phone",
   "#email",
   "#message",
   "ul.promises",
   ".consent",
   "#consent-error",
   "p.fee-note",
   ".submit-row",
   "#form-status"
];

const approvedFeeNote = "* כל אגרה, באם תידרש, תושת על הלקוח.";
const approvedConsentLine = "קראתי ואני מסכים/ה למדיניות הפרטיות *";
const approvedPromisesText = "הצעת מחיר ללא התחייבות מענה מהיר תוך 24 שעות";

const mockupEmailLabel = "אי־מייל";
const approvedEmailLabel = "אימייל";

export function applyApprovedContactOrder(mockupText) {
   const originalSequence = `${approvedFeeNote} ${approvedConsentLine} ${approvedPromisesText}`;
   const approvedSequence = `${approvedPromisesText} ${approvedConsentLine} ${approvedFeeNote}`;
   if (!mockupText.includes(originalSequence)) throw new Error("the mockup contact text no longer holds the fee note, consent line and promises in the old order");
   const reordered = mockupText.replace(originalSequence, approvedSequence);
   if (!reordered.includes(mockupEmailLabel)) throw new Error("the mockup contact text no longer holds the old email label");
   return `${reordered.replaceAll(mockupEmailLabel, approvedEmailLabel)}`;
}

export const approvedThirdTestimonial = {
   paragraphs: [
      "אין על השירות שלך",
      "אחרי שנים שאני עובד איתך",
      "אני מרוצה מאוד מהשירות והיחס שלך",
      "שירות מקצועי ונוח"
   ],
   author: "פיראס להוואני"
};

const removedOpenFilesButtonText = "פתיחת תיקים חינם";

export function applyRemovedOpenFilesButton(mockupText) {
   if (!mockupText.includes(removedOpenFilesButtonText)) throw new Error("the mockup text no longer holds the removed open files button");
   return mockupText.replace(`${removedOpenFilesButtonText} `, "");
}

export function applyApprovedHomeTestimonial(mockupText) {
   const anchor = "יחיאל אזולאי רואה חשבון קצת עליי";
   if (!mockupText.includes(anchor)) throw new Error("the mockup home text no longer ends its testimonials right before the about section");
   const thirdText = [...approvedThirdTestimonial.paragraphs, approvedThirdTestimonial.author].join(" ");
   return mockupText.replace(anchor, `יחיאל אזולאי רואה חשבון ${thirdText} קצת עליי`);
}

export const approvedPrivacyPolicy = {
   title: "מדיניות פרטיות",
   intro: "צפנת דוכן – יועצת מס מכבדת את פרטיות הגולשים באתר. כאן מוסבר איזה מידע נאסף באתר, למה הוא משמש ומה הזכויות שלכם.",
   sections: [
      {
         heading: "איזה מידע נאסף",
         items: [
            "בטופס יצירת קשר: שם, טלפון, אימייל ותוכן הפנייה, שאתם ממלאים מרצונכם.",
            "עם שליחת הטופס, שירות הטפסים עשוי לשמור גם כתובת IP, סוג הדפדפן, מועד השליחה והעמוד שממנו נשלחה הפנייה.",
            "נתוני גלישה באתר, כמפורט בסעיף ״עוגיות וכלי מדידה״."
         ]
      },
      {
         heading: "למה המידע משמש",
         items: ["פרטי הטופס משמשים רק כדי לחזור אליכם ולתת מענה לפנייה."]
      },
      {
         heading: "היכן המידע נשמר ולכמה זמן",
         items: [
            "הפניות נשלחות דרך שירות הטפסים Web3Forms לתיבת המייל של המשרד, ונשמרות בה ללא הגבלת זמן.",
            "Web3Forms שומר עותק של כל פנייה למשך 3 שנים. מחיקה אוטומטית עשויה להימשך עוד כמה ימים.",
            "האתר מאוחסן בשירות Vercel. פרטי הטופס לא עוברים דרכו."
         ]
      },
      {
         heading: "עוגיות וכלי מדידה",
         items: [
            "באתר פועל כלי המדידה Google Analytics של Google. המשך השימוש באתר (גלילה, לחיצה או ״הבנתי״ בהודעת העוגיות) מהווה הסכמה למדידה, ורק אז היא מתחילה.",
            "במדידה נאספים נתונים כמו העמודים שנצפו, לחיצות באתר, סוג המכשיר והדפדפן, אזור משוער ומקור ההגעה לאתר. הפרטים שממלאים בטופס לא נשלחים ל-Google Analytics.",
            "ההסכמה כוללת גם פרסום: Google תוכל להשתמש בנתונים האלה לצורכי פרסום, כולל התאמה אישית של מודעות, ובהמשך ייתכן שנשתמש בהם כדי להציג מודעות למי שביקרו באתר. כרגע לא פועל באתר כלי פרסום נוסף.",
            "הנתונים נשמרים בשרתי Google, שעשויים להיות מחוץ לישראל. העוגיות של Google Analytics נשמרות בדפדפן עד שנתיים.",
            "אפשר להפסיק את המדידה בכל עת בכפתור ״הפסקת המדידה״. עוגיות שכבר נשמרו נשארות בדפדפן עד שיפוגו או עד שתמחקו אותן.",
            "הגדרות הנגישות והבחירה לגבי המדידה נשמרות בדפדפן שלך בלבד.",
            "בעמוד יצירת הקשר מוטמעת מפה של Google Maps. היא נטענת אוטומטית עם הכניסה לעמוד, גם אם הפסקתם את המדידה. למי שהמדידה פועלת אצלו היא נטענת מראש ברקע כבר בדף הבית. עם טעינת המפה Google מקבלת את כתובת ה-IP שלכם ועשויה להשתמש בעוגיות משלה."
         ]
      },
      {
         heading: "העברת מידע לאחרים",
         items: [
            "פרטי הטופס לא יימסרו לצד שלישי לצורכי שיווק.",
            "נתוני הגלישה שנאספים במדידה נמסרים ל-Google למדידה ולפרסום, כמפורט בסעיף ״עוגיות וכלי מדידה״."
         ]
      },
      {
         heading: "הזכויות שלכם",
         items: ["אתם רשאים לעיין במידע שנשמר עליכם, לבקש לתקן אותו או למחוק אותו: 050-8858483, tzafnatduchan@gmail.com"]
      }
   ],
   closing: "המדיניות עודכנה לאחרונה בתאריך 30.12.2026."
};

export const approvedCookieBannerText = "המשך השימוש באתר מהווה הסכמה לשימוש בעוגיות, בהתאם למדיניות הפרטיות.";
export const cookieBannerPrivacyLinkText = "מדיניות הפרטיות";

export const privacyHeadings = approvedPrivacyPolicy.sections.map(section => section.heading);

export function buildApprovedPrivacyBodyText() {
   const sectionTexts = approvedPrivacyPolicy.sections.map(section => `${section.heading} ${section.items.join(" ")}`);
   return [approvedPrivacyPolicy.intro, ...sectionTexts, approvedPrivacyPolicy.closing].join(" ");
}

export function buildApprovedPrivacyMainText() {
   return `${approvedPrivacyPolicy.title} ${buildApprovedPrivacyBodyText()}`;
}

export const privacyFailureText = "לא הצלחנו לטעון את מדיניות הפרטיות.";
export const privacyNewTabLinkName = "פתיחת מדיניות הפרטיות בכרטיסייה חדשה";
export const privacyLoadingText = "טוען…";
export const privacyCloseButtonName = "סגירת מדיניות הפרטיות";

export const expectedRenderBlueprint = {
   serviceName: "tzafnat-tax-website",
   buildCommand: "mkdir -p dist && cp -r *.html css js fonts images favicon.ico robots.txt sitemap.xml dist/",
   staticPublishPath: "./dist",
   rewrites: [
      { source: "/services", destination: "/services.html" },
      { source: "/contact", destination: "/contact.html" },
      { source: "/faq", destination: "/faq.html" },
      { source: "/privacy", destination: "/privacy.html" }
   ]
};
