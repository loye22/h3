// Cookie / consent settings. Edit this file, nothing else, to fill in your details.
// Nothing optional (statistics, marketing) ever loads before the visitor says yes.

export const CONSENT = {
  // ---- WHO is responsible for this site (shown in the cookie policy: required by GDPR Art. 13).
  //      Fill in the company that operates H3 Collection. Empty fields show a visible "to complete" mark on the policy page.
  controller: {
    name: "",      // e.g. "SC EXEMPLU SRL"
    cui: "",       // e.g. "RO12345678"
    regCom: "",    // e.g. "J40/1234/2020"
    address: "",   // registered office
    email: "",     // contact for privacy questions
  },
  privacyUrl: "https://www.h3collection.ro/policies/privacy-policy",   // your privacy policy (Shopify creates /policies/privacy-policy)
  updated: "2026-12-30",   // date of the last change of the cookie policy

  // ---- Optional tools. Leave the ID empty = the tool is NOT loaded and not listed.
  //      With an ID: it loads only after the visitor accepts that category.
  metaPixelId: "",   // Meta (Facebook) Pixel ID, digits only, e.g. "123456789012345"  -> category "Marketing"
  ga4Id: "",         // Google Analytics 4 measurement ID, e.g. "G-XXXXXXXXXX"          -> category "Statistics"

  // ---- Consent record
  version: 1,   // raise this number when the policy changes: everybody is asked again
  months: 12,   // how long a choice is remembered before asking again
};
