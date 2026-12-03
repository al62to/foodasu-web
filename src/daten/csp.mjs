// Content-Security-Policy per <meta> (AP-127, Befund N3). GitHub Pages lässt keine eigenen Header zu, darum steht die
// Richtlinie im Kopf jeder Seite (src/layouts/Basis.astro und Weiterleitung.astro). "frame-ancestors" geht per meta nicht.
// Der Bau trägt nach "script-src 'self'" und "style-src 'self'" die sha256-Hashes der eingebetteten Skripte und
// Stylesheets der jeweiligen Seite ein (tools/csp_hashes.mjs); 'unsafe-inline' steht bei script-src nie.
// style-src-attr erlaubt nur style="…"-Attribute (feste Maße und Lagen von Bildern); Stylesheets bleiben per Hash
// geregelt. font-src erlaubt data:, weil Vite die kleine Logo-Schrift (Pacifico, Motive.css) als data:-Adresse einbettet.
export const csp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "media-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');
