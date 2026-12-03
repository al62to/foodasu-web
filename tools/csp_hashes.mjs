// Trägt nach dem Bau in jede HTML-Seite die sha256-Hashes ihrer eingebetteten Skripte und Stylesheets in die
// Content-Security-Policy ein (AP-127, Befund N3). Der Bau endet mit Fehler, wenn eine Seite die Richtlinie nicht hat,
// ein onclick-Attribut oder einen javascript:-Link enthält.
// Daten-Skripte (type="application/ld+json", "application/json") führt der Browser nicht aus; sie brauchen keinen Hash.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const META = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"\s*\/?>/i;

function htmlDateien(ordner) {
  const liste = [];
  for (const e of readdirSync(ordner, { withFileTypes: true })) {
    const pfad = join(ordner, e.name);
    if (e.isDirectory()) liste.push(...htmlDateien(pfad));
    else if (e.name.endsWith('.html')) liste.push(pfad);
  }
  return liste;
}

const hash = (text) => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

export function eintragen(html) {
  const m = html.match(META);
  if (!m) throw new Error('keine Content-Security-Policy');
  const skripte = [];
  for (const s of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/i.test(s[1])) continue;
    if (/\btype\s*=\s*["']?application\/(ld\+)?json/i.test(s[1])) continue;
    skripte.push(hash(s[2]));
  }
  const stile = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((s) => hash(s[1]));
  const mit = (richtlinie, name, hashes) =>
    richtlinie.replace(new RegExp(`(^|; )${name} 'self'(?=;|$)`), `$1${name} 'self'${hashes.length ? ' ' + [...new Set(hashes)].join(' ') : ''}`);
  const neu = mit(mit(m[1], 'script-src', skripte), 'style-src', stile);
  return html.replace(META, (g) => g.replace(m[1], neu));
}

export function cspEintragen(ordner) {
  let seiten = 0;
  let hashes = 0;
  for (const datei of htmlDateien(ordner)) {
    const roh = readFileSync(datei, 'utf8');
    try {
      const ohneBloecke = roh.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '');
      if (/\son[a-z]+\s*=\s*["']/i.test(ohneBloecke)) throw new Error('Inline-Ereignisattribut (onclick o. ä.) würde blockiert');
      if (/(href|src|action)\s*=\s*["']\s*javascript:/i.test(roh)) throw new Error('javascript:-Adresse würde blockiert');
      const neu = eintragen(roh);
      writeFileSync(datei, neu);
      hashes += (neu.match(/'sha256-/g) || []).length;
      seiten += 1;
    } catch (fehler) {
      throw new Error(`CSP ${datei}: ${fehler.message}`);
    }
  }
  return { seiten, hashes };
}
