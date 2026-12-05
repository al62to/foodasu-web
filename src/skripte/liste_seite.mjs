// Seite /l/: zeigt die Einkaufsliste aus dem Link (Teil hinter dem #), hakt ab und schickt die Häkchen als neuen Link
// zurück (AP-112; Vorgabe der Projektleitung vom 08.11.2026, Abschnitte 3 und 7; Konzept 5.3). Gelesen, zusammengeführt
// und gebaut wird nur mit dem Kern unter src/skripte/teilen/ (dieselben Regeln wie in der App, geprüft mit denselben
// Testfällen); hier steht nur die Oberfläche. Der Zustand einer Liste im Browser ist der Stand aus Format Abschnitt 4
// plus eigene Angaben (Name, authorId für diese Liste, Zeitpunkt des Öffnens, "neu", Bildschirm anlassen), im lokalen
// Speicher unter foodasu-liste-<listId>. Nichts davon geht an einen Server; Texte aus dem Link kommen nur als Text
// (textContent) auf die Seite, nie als HTML.
import { lesen, schreiben } from './teilen/kodierung.mjs';
import { GRENZEN, KENNUNG_BYTE, STATUS, hat, istKennung, istObjekt, kuerzen, neueKennung, setze, zeitNach } from './teilen/umschlag.mjs';
import { F, aufraeumen, allesErledigt, haekchen, obenNotiz, standBegrenzen, umschlagBegrenzen, zusammenfuehren } from './teilen/zusammenfuehren.mjs';
import { oeffnenAdresse } from './teilen/app_oeffnen.mjs';
import { istApple, smsAdresse, wegAdresse, wegAus } from './teilen/zurueck_wege.mjs';
import { mengeText, ordnen, standZeit } from './teilen/anzeige.mjs';
import app from '../daten/teilen_app.json';
import { listeTexte as T } from '../daten/liste_seite.mjs';
// QR-Code am Computer: uqr (MIT, Fassung fest in package.json), im Skript der Seite mitgebaut.
import { encode } from 'uqr';

const PRAEFIX = 'foodasu-liste-';
const SPEICHER_TAGE = 60;
const jetztSek = () => Math.floor(Date.now() / 1000);
const fuelle = (vorlage, werte = {}) => vorlage.replace(/\{(\w+)\}/g, (_, name) => String(werte[name] ?? ''));

const wurzel = document.querySelector('[data-l-seite]');
const BASIS = wurzel.dataset.basis;
const $ = (auswahl) => document.querySelector(auswahl);
const kopf = {
  ueberzeile: $('.s-kopf .ueberzeile'),
  titel: $('[data-l-titel]'),
  stand: $('[data-l-stand]'),
  wachZeile: $('[data-l-wach-zeile]'),
  wach: $('[data-l-wach]'),
  neuer: $('[data-l-neuer]'),
  neuerKnopf: $('[data-l-neuer-knopf]'),
  notiz: $('[data-l-notiz]'),
  notizTitel: $('[data-l-notiz-titel]'),
  notizText: $('[data-l-notiz-text]'),
};
const teil = {
  hinweis: $('[data-l-hinweis]'),
  hinweisText: $('[data-l-hinweis-text]'),
  hinweisWeiter: $('[data-l-hinweis-weiter]'),
  hinweisOeffnen: $('[data-l-hinweis-oeffnen]'),
  ohneSpeicher: $('[data-l-ohne-speicher]'),
  name: $('[data-l-name]'),
  nameText: $('[data-l-name-text]'),
  nameFeld: $('[data-l-name-feld]'),
  nameSpaeter: $('[data-l-name-spaeter]'),
  liste: $('[data-l-liste]'),
  eintraege: $('[data-l-eintraege]'),
  zurueck: $('[data-l-zurueck]'),
  zurueckTitel: $('[data-l-zurueck-titel]'),
  zurueckText: $('[data-l-zurueck-text]'),
  frage: $('[data-l-frage]'),
  senden: $('[data-l-senden]'),
  sendenText: $('[data-l-senden-text]'),
  andere: $('[data-l-andere]'),
  notizFeldTitel: $('[data-l-notiz-feld-titel]'),
  notizEingabe: $('[data-l-notiz-eingabe]'),
  als: $('[data-l-als]'),
  alsText: $('[data-l-als-text]'),
  wege: $('[data-l-wege]'),
  whatsapp: $('[data-l-weg="whatsapp"]'),
  sms: $('[data-l-weg="sms"]'),
  kopieren: $('[data-l-weg="kopieren"]'),
  status: $('[data-l-status]'),
  selbst: $('[data-l-selbst]'),
  browser: $('[data-l-browser]'),
  entfernen: $('[data-l-entfernen]'),
  qr: $('[data-l-qr]'),
  qrBild: $('[data-l-qr-bild]'),
  appOeffnen: $('[data-l-app-oeffnen]'),
};
const symbol = (name) => document.querySelector(`template[data-l-symbol="${name}"]`).content.firstElementChild.cloneNode(true);
const element = (marke, klasse, text) => {
  const neu = document.createElement(marke);
  if (klasse) neu.className = klasse;
  if (text !== undefined) neu.textContent = text;
  return neu;
};

// ---- Speicher im Browser (alles in try/catch: ohne Speicher geht die Seite trotzdem) ----------------------------

// Notizen im Speicher: seit AP-114 eine je Person ({authorId: [text, zeit]}). Ein Eintrag aus der Zeit davor trägt
// höchstens eine Notiz [text, zeit, authorId]; sie wird so umgedeutet, alles andere heißt keine Notiz (die Seite war
// mit der alten Form nie live).
function notizenAusSpeicher(nt) {
  if (istObjekt(nt)) return nt;
  const notizen = {};
  if (Array.isArray(nt) && typeof nt[0] === 'string' && Number.isInteger(nt[1]) && istKennung(nt[2])) setze(notizen, nt[2], [nt[0], nt[1]]);
  return notizen;
}

function datensatzPruefen(wert, listId) {
  if (!istObjekt(wert) || wert.format !== 1 || !istKennung(wert.autor) || typeof wert.name !== 'string') return null;
  const stand = wert.stand;
  if (!istObjekt(stand) || stand.id !== listId || !Array.isArray(stand.e) || !istObjekt(stand.a) || !istObjekt(stand.g)) return null;
  if (!stand.e.every((eintrag) => Array.isArray(eintrag) && eintrag.length === 13)) return null;
  return { ...wert, stand: { ...stand, nt: notizenAusSpeicher(stand.nt) }, neu: Array.isArray(wert.neu) ? wert.neu : [], wach: wert.wach !== false };
}

// { ok: Speicher lesbar, datensatz: gültiger Eintrag oder null }
function speicherLesen(listId) {
  try {
    const roh = localStorage.getItem(PRAEFIX + listId);
    if (roh === null) return { ok: true, datensatz: null };
    try { return { ok: true, datensatz: datensatzPruefen(JSON.parse(roh), listId) }; } catch { return { ok: true, datensatz: null }; }
  } catch {
    return { ok: false, datensatz: null };
  }
}

// Einträge, die 60 Tage nicht geöffnet wurden, löscht die Seite beim Laden selbst (auch kaputte Einträge).
function altesEntfernen(jetzt) {
  try {
    const weg = [];
    for (let nummer = 0; nummer < localStorage.length; nummer++) {
      const schluessel = localStorage.key(nummer);
      if (!schluessel || !schluessel.startsWith(PRAEFIX)) continue;
      let wert = null;
      try { wert = JSON.parse(localStorage.getItem(schluessel)); } catch { /* kaputt: weg */ }
      if (!istObjekt(wert) || typeof wert.geoeffnet !== 'number' || jetzt - wert.geoeffnet > SPEICHER_TAGE * GRENZEN.tag) weg.push(schluessel);
    }
    for (const schluessel of weg) localStorage.removeItem(schluessel);
  } catch { /* ohne Speicher gibt es nichts zu löschen */ }
}

// ---- Zustand der Seite -------------------------------------------------------------------------------------------

// { listId, kodierung, kw, datensatz: { format, name, autor, stand, geoeffnet, neu, wach, gefragt }, speicherOk,
// wartet }. kw ist der Weg aus dem geöffneten Link (AP-122); er steht nur im Link und kommt nicht in den Speicher.
let zustand = null;
let nachName = null; // was nach dem Speichern des Namens passiert (Senden)

function speichern() {
  if (!zustand.speicherOk) return;
  try {
    localStorage.setItem(PRAEFIX + zustand.listId, JSON.stringify(zustand.datensatz));
  } catch {
    zustand.speicherOk = false;
    teil.ohneSpeicher.hidden = false;
  }
}

// Vor jeder eigenen Änderung den neuesten Eintrag lesen (ein zweiter Tab kann geschrieben haben).
function frisch() {
  if (!zustand.speicherOk) return;
  const { ok, datensatz } = speicherLesen(zustand.listId);
  if (ok && datensatz) {
    zustand.datensatz = datensatz;
    zustand.wartet = null;
    kopf.neuer.hidden = true;
  }
}

const standVon = () => zustand.datensatz.stand;
const nameVon = (id) => (id && hat(standVon().a, id) ? standVon().a[id] : '');
const absender = () => nameVon(standVon().by);

function alleAusblenden() {
  for (const bereich of [teil.hinweis, teil.ohneSpeicher, teil.name, teil.liste, teil.zurueck, teil.browser, teil.qr, kopf.stand, kopf.wachZeile, kopf.neuer, teil.hinweisWeiter, teil.hinweisOeffnen, teil.appOeffnen]) bereich.hidden = true;
}

function zeigeHinweis(texte, werte = {}, { ueberzeile = T.ueberzeileOhneName, weiter = null } = {}) {
  zustand = null;
  alleAusblenden();
  kopf.ueberzeile.textContent = ueberzeile;
  kopf.titel.textContent = fuelle(texte.titel, werte);
  teil.hinweisText.textContent = fuelle(texte.text, werte);
  if (weiter) { teil.hinweisWeiter.textContent = weiter; teil.hinweisWeiter.hidden = false; }
  teil.hinweis.hidden = false;
  wachLoesen();
}

// Art h ohne App (Vorgabe 3.1): kurze Seite für den, der die Liste geschickt hat.
function zeigeHaekchen(umschlag) {
  const von = hat(umschlag.a, umschlag.by) ? umschlag.a[umschlag.by] : '';
  const bekannt = speicherLesen(umschlag.id).datensatz?.stand;
  const fuer = bekannt && hat(bekannt.a, bekannt.by) ? bekannt.a[bekannt.by] : '';
  const anzahl = umschlag.s.filter(([, status]) => status === STATUS.erledigt).length;
  const H = T.haekchen;
  const text = !von ? H.textOhneName : umschlag.done === 1 ? H.textFertig : anzahl === 1 ? H.textEine : anzahl > 1 ? H.text : H.textOhneName;
  zeigeHinweis({ titel: von ? H.titel : H.titelOhneName, text }, { von, anzahl }, {
    ueberzeile: fuer ? fuelle(H.fuer, { absender: fuer }) : T.ueberzeileOhneName,
    weiter: H.weiter,
  });
  // „In FoodAsu öffnen“: dieselbe Adresse; wo die App mit der Website verknüpft ist (AP-113), öffnet sie die App; in
  // Android-Browsern über eine intent-Adresse (AP-114, src/skripte/teilen/app_oeffnen.mjs).
  teil.hinweisOeffnen.href = appAdresse();
  teil.hinweisOeffnen.hidden = false;
}

// ---- Öffnen eines Links (beim Laden und bei hashchange) ----------------------------------------------------------

async function oeffnen() {
  const kodierung = location.hash.replace(/^#/, '');
  if (!kodierung) return zeigeHinweis(T.leer);
  const gelesen = await lesen(kodierung);
  if (gelesen.fehler) return zeigeHinweis(gelesen.fehler === 'neuere_version' ? T.neuereVersion : T.kaputt);
  const jetzt = jetztSek();
  // Zeiten in der Zukunft gelten ab hier als jetzt, im Umschlag und im gespeicherten Stand (Format 3.6, AP-134).
  const umschlag = umschlagBegrenzen(gelesen.umschlag, jetzt);
  if (umschlag.k === 'p') return zeigeHinweis(T.profil);
  if (umschlag.k === 'h') return zeigeHaekchen(umschlag);
  const { ok, datensatz: alt } = speicherLesen(umschlag.id);
  const vorher = alt?.stand ? standBegrenzen(alt.stand, jetzt) : null;
  const aus = zusammenfuehren(vorher, umschlag);
  if (aus.fehler) return zeigeHinweis(T.kaputt);
  const stand = aufraeumen(aus.stand, jetzt);
  // Die eigene authorId bleibt, solange es den Eintrag im Speicher gibt (sie steht nach einem Nachtrag auch in a, wenn
  // die Häkchen schon beim Absender waren); eine neue darf mit keiner bekannten Person zusammenfallen.
  let autor = istKennung(alt?.autor) ? alt.autor : null;
  while (!autor || (autor !== alt?.autor && (hat(stand.a, autor) || autor === stand.by || hat(stand.nt, autor)))) autor = neueKennung(KENNUNG_BYTE.autor);
  zustand = {
    listId: umschlag.id,
    kodierung,
    kw: umschlag.kw ?? null,
    speicherOk: ok,
    wartet: null,
    datensatz: {
      format: 1, name: alt?.name ?? '', autor, stand, geoeffnet: jetzt,
      // "neu" nur bei einem Nachtrag zu einer Liste, die hier schon offen war, bis zum nächsten Öffnen.
      neu: vorher ? aus.ergebnis.neu : [],
      wach: alt?.wach ?? true,
      gefragt: alt?.gefragt ?? false,
    },
  };
  speichern();
  alleAusblenden();
  teil.ohneSpeicher.hidden = zustand.speicherOk;
  teil.liste.hidden = false;
  teil.browser.hidden = !zustand.speicherOk;
  zeigeListe();
  zeigeName(!zustand.datensatz.name && !zustand.datensatz.gefragt);
  wachZeigen();
  zeigeQr();
  zeigeAppOeffnen();
  dienstAnmelden();
}

// ---- Anzeige der Liste ----------------------------------------------------------------------------------------

function zaehlen(stand) {
  const aktiv = stand.e.filter((eintrag) => eintrag[F.status] !== STATUS.gestrichen);
  return {
    alle: aktiv.length,
    erledigt: aktiv.filter((eintrag) => eintrag[F.status] === STATUS.erledigt).length,
    nicht: aktiv.filter((eintrag) => eintrag[F.status] === STATUS.nichtBekommen).sort((x, y) => x[F.ordnung] - y[F.ordnung]).map((eintrag) => eintrag[F.text]),
  };
}

function eintragZeile(eintrag, { neu }) {
  const status = eintrag[F.status];
  const eigen = eintrag[F.statusVon] === zustand.datensatz.autor;
  const zeile = element('li', 'l-eintrag');
  zeile.dataset.id = eintrag[F.id];
  zeile.dataset.status = status;
  const menge = mengeText(eintrag[F.menge], eintrag[F.einheit], app);
  const name = element('span', 'l-name');
  if (menge) { name.append(element('span', 'l-menge', menge), ' '); }
  name.append(eintrag[F.text]);
  const text = element('span', 'l-text');
  text.append(name);
  if (eintrag[F.notiz]) text.append(element('span', 'l-notiz', eintrag[F.notiz]));
  const vermerk = (inhalt, klasse = 'l-vermerk') => { const neuerVermerk = element('span', klasse); neuerVermerk.append(...inhalt); text.append(neuerVermerk); };
  const vonName = nameVon(eintrag[F.statusVon]);
  if (status === STATUS.gestrichen) {
    vermerk([symbol('strich'), vonName ? fuelle(T.liste.gestrichenVon, { von: vonName }) : T.liste.gestrichen]);
    const fest = element('div', 'l-haken l-fest');
    const kreis = element('span', 'l-kreis');
    kreis.setAttribute('aria-hidden', 'true');
    kreis.append(symbol('strich'));
    fest.append(kreis, text);
    zeile.append(fest);
    return zeile;
  }
  if (status === STATUS.nichtBekommen) vermerk([symbol('nicht'), eigen || !vonName ? T.liste.nichtBekommen : fuelle(T.liste.nichtBekommenVon, { von: vonName })]);
  if (status === STATUS.erledigt && !eigen && vonName) vermerk([fuelle(T.liste.erledigtVon, { von: vonName })]);
  if (neu && status !== STATUS.erledigt) vermerk([T.liste.neu], 'l-neu');
  const haken = element('button', 'l-haken');
  haken.type = 'button';
  haken.setAttribute('role', 'checkbox');
  haken.setAttribute('aria-checked', String(status === STATUS.erledigt));
  haken.dataset.art = 'haken';
  const kreis = element('span', 'l-kreis');
  kreis.setAttribute('aria-hidden', 'true');
  kreis.append(symbol(status === STATUS.nichtBekommen ? 'nicht' : 'haken'));
  haken.append(kreis, text);
  haken.addEventListener('click', () => setzeStatus(eintrag[F.id], status === STATUS.erledigt ? STATUS.offen : STATUS.erledigt, 'haken'));
  zeile.append(haken);
  if (status !== STATUS.erledigt) {
    const nicht = status === STATUS.nichtBekommen;
    const knopf = element('button', 'l-nicht');
    knopf.append(symbol(nicht ? 'zurueck' : 'nicht'), nicht ? T.liste.zuruecknehmen : T.liste.nichtBekommen);
    knopf.type = 'button';
    knopf.dataset.art = 'nicht';
    knopf.setAttribute('aria-label', fuelle(nicht ? T.liste.zuruecknehmenName : T.liste.nichtBekommenName, { eintrag: eintrag[F.text] }));
    knopf.addEventListener('click', () => setzeStatus(eintrag[F.id], nicht ? STATUS.offen : STATUS.nichtBekommen, 'nicht'));
    zeile.append(knopf);
  }
  return zeile;
}

function zeigeListe(fokus = null) {
  const stand = standVon();
  const absenderName = absender();
  kopf.ueberzeile.textContent = absenderName ? fuelle(T.ueberzeile, { absender: absenderName }) : T.ueberzeileOhneName;
  kopf.titel.textContent = stand.n;
  const zahl = zaehlen(stand);
  kopf.stand.textContent = `${fuelle(T.stand, { zeit: standZeit(stand.t) })} · ${fuelle(T.fortschritt, zahl)}`;
  kopf.stand.hidden = false;
  zeigeNotiz(stand);
  const neu = new Set(zustand.datensatz.neu);
  const { gruppen, erledigt } = ordnen(stand, app);
  const inhalt = document.createDocumentFragment();
  for (const gruppe of gruppen) {
    const block = element('div', 'l-gruppe');
    if (gruppe.name) block.append(element('h2', 'l-gruppe-titel', gruppe.name));
    else block.append(element('h2', 'vh', T.liste.titel));
    const liste = element('ul', 'l-eintraege');
    for (const eintrag of gruppe.eintraege) liste.append(eintragZeile(eintrag, { neu: neu.has(eintrag[F.id]) }));
    block.append(liste);
    inhalt.append(block);
  }
  if (erledigt.length) {
    const block = element('div', 'l-gruppe l-erledigt');
    const titel = element('h2', 'l-gruppe-titel', T.liste.erledigt);
    titel.append(' ', element('span', 'l-anzahl', String(erledigt.length)));
    block.append(titel);
    const liste = element('ul', 'l-eintraege');
    for (const eintrag of erledigt) liste.append(eintragZeile(eintrag, { neu: false }));
    block.append(liste);
    inhalt.append(block);
  }
  teil.eintraege.replaceChildren(inhalt);
  if (fokus) teil.eintraege.querySelector(`[data-id="${CSS.escape(fokus.id)}"] [data-art="${fokus.art}"]`)?.focus();
  zeigeZurueck();
}

// Text des Hauptknopfs (AP-122b): Bei sehr großer Schrift (Seite schmaler als 19,5em, wie in liste.css) je Wort ein
// eigenes Element, damit der Knopf nur zwischen Wörtern umbricht, nie im Wort (auch nicht nach dem Strich in
// „E-Mail“); der Text selbst (textContent) bleibt derselbe. Sonst einfacher Text wie bisher (normale Schrift bleibt
// pixelgleich).
const schmal = window.matchMedia('(max-width: 19.5em)');
function knopfText(ziel, text) {
  if (!schmal.matches) { ziel.textContent = text; return; }
  const teile = [];
  text.split(' ').forEach((wort, stelle) => { if (stelle) teile.push(' '); teile.push(element('span', 'l-wort', wort)); });
  ziel.replaceChildren(...teile);
}
schmal.addEventListener('change', () => { if (zustand) zeigeZurueck(); });

function zeigeZurueck() {
  const { autor, name } = zustand.datensatz;
  const stand = standVon();
  const eigene = stand.e.some((eintrag) => eintrag[F.statusVon] === autor && eintrag[F.status] !== STATUS.gestrichen);
  teil.zurueck.hidden = !eigene;
  const fertig = allesErledigt(stand);
  const absenderName = absender();
  teil.zurueck.classList.toggle('fertig', fertig);
  teil.zurueckTitel.textContent = fertig ? T.zurueck.fertigTitel : T.zurueck.titel;
  teil.zurueckText.textContent = absenderName ? fuelle(T.zurueck.text, { absender: absenderName }) : T.zurueck.textOhneName;
  // Hauptknopf nach dem Weg, auf dem die Liste kam (AP-122); mit allem erledigt steht die Frage darüber.
  const weg = wegAus(zustand.kw);
  teil.frage.hidden = !fertig;
  teil.frage.textContent = absenderName ? fuelle(T.zurueck.fertigFrage, { absender: absenderName }) : T.zurueck.fertigFrageOhneName;
  knopfText(teil.sendenText, fertig
    ? T.zurueck.fertigKnopf[weg]
    : (absenderName ? fuelle(T.zurueck.knopf[weg], { absender: absenderName }) : T.zurueck.knopfOhneName[weg]));
  teil.als.hidden = !name;
  teil.alsText.textContent = fuelle(T.name.als, { ich: name });
}

function setzeStatus(id, status, art) {
  frisch();
  const eintrag = standVon().e.find((teilstueck) => teilstueck[F.id] === id);
  if (!eintrag || eintrag[F.status] === STATUS.gestrichen) return zeigeListe();
  eintrag[F.status] = status;
  // Eigene Änderung: mindestens eine Sekunde nach dem bisherigen Stand (Format 6.3), damit sie nie still verliert;
  // ein bisheriger Stand in der Zukunft zählt als jetzt (3.6).
  eintrag[F.statusZeit] = zeitNach(jetztSek(), eintrag[F.statusZeit]);
  eintrag[F.statusVon] = zustand.datensatz.autor;
  speichern();
  teil.wege.hidden = true;
  zeigeListe({ id, art });
}

// ---- Name ------------------------------------------------------------------------------------------------------

function zeigeName(sichtbar, { senden = false } = {}) {
  teil.name.hidden = !sichtbar;
  if (!sichtbar) return;
  const absenderName = absender();
  teil.nameText.textContent = senden ? T.name.textSenden : absenderName ? fuelle(T.name.text, { absender: absenderName }) : T.name.textOhneName;
  teil.nameFeld.value = zustand.datensatz.name;
  if (senden) { teil.name.scrollIntoView({ block: 'center' }); teil.nameFeld.focus(); }
}

teil.name.addEventListener('submit', (ereignis) => {
  ereignis.preventDefault();
  const name = kuerzen(teil.nameFeld.value.trim(), GRENZEN.name);
  if (!name) { teil.nameFeld.focus(); return; }
  frisch();
  zustand.datensatz.name = name;
  zustand.datensatz.gefragt = true;
  speichern();
  zeigeName(false);
  zeigeZurueck();
  const danach = nachName;
  nachName = null;
  if (danach) danach();
});
teil.nameSpaeter.addEventListener('click', () => {
  frisch();
  zustand.datensatz.gefragt = true;
  speichern();
  nachName = null;
  zeigeName(false);
});
document.querySelector('[data-l-aendern]').addEventListener('click', () => zeigeName(true, { senden: false }));

// ---- Notiz (Nachtrag 09.11.2026) ------------------------------------------------------------------------------------

// Oben unter Absender und Stand die neueste Notiz einer anderen Person (Format 5.4b, eine Notiz je Person seit
// AP-114); die eigene steht nie oben, sondern im Feld beim Zurückschicken.
function zeigeNotiz(stand) {
  const ich = zustand.datensatz.autor;
  const oben = obenNotiz(stand, ich);
  kopf.notiz.hidden = !oben;
  if (oben) {
    const von = nameVon(oben[2]);
    kopf.notizTitel.textContent = von ? fuelle(T.notiz.von, { von }) : T.notiz.ohneName;
    kopf.notizText.textContent = oben[0];
  }
  const absenderName = absender();
  teil.notizFeldTitel.textContent = absenderName ? fuelle(T.zurueck.notizFeld, { absender: absenderName }) : T.zurueck.notizFeldOhneName;
  const eigene = hat(stand.nt, ich) ? stand.nt[ich] : null;
  if (eigene && document.activeElement !== teil.notizEingabe && !teil.notizEingabe.value) teil.notizEingabe.value = eigene[0];
}

// Übernimmt die Notiz aus dem Feld als eigene (Zeit mindestens eine Sekunde nach der bisherigen eigenen, Format 6.3);
// ein leeres Feld leert nur eine eigene Notiz, die es schon gab.
function notizUebernehmen(stand, ich) {
  const textNeu = kuerzen(teil.notizEingabe.value.trim(), GRENZEN.text);
  const eigene = hat(stand.nt, ich) ? stand.nt[ich] : null;
  if (textNeu === (eigene ? eigene[0] : '')) return;
  setze(stand.nt, ich, [textNeu, zeitNach(jetztSek(), eigene ? eigene[1] : 0)]);
  speichern();
}

// ---- Häkchen zurückschicken ---------------------------------------------------------------------------------------

function nachricht(stand, name, fertig) {
  const zahl = zaehlen(stand);
  const werte = { ich: name, liste: stand.n, erledigt: zahl.erledigt, alle: zahl.alle, nicht: zahl.nicht.join(', ') };
  const vorlage = fertig
    ? (zahl.nicht.length ? T.zurueck.nachrichtFertigNicht : T.zurueck.nachrichtFertig)
    : (zahl.nicht.length ? T.zurueck.nachrichtNicht : T.zurueck.nachricht);
  return fuelle(vorlage, werte);
}

// art "weg": Hauptknopf, öffnet die App des Wegs (kw) mit fertigem Text; art "andere": „Andere App wählen“, das
// Teilen-Fenster des Browsers. Geht das Teilen-Fenster nicht (fehlt oder Fehler außer Abbrechen) oder ist die Adresse
// für den Weg zu lang, erscheinen die bisherigen Wege („So schickst du den Link:“).
async function senden(art = 'weg') {
  frisch();
  const { stand, autor, name } = zustand.datensatz;
  if (!name) { nachName = () => senden(art); zeigeName(true, { senden: true }); return; }
  notizUebernehmen(stand, autor);
  const umschlag = haekchen(stand, autor, name, jetztSek());
  const link = `${BASIS}#${await schreiben(umschlag)}`;
  const eigeneNotiz = umschlag.nt?.[0]?.[0] ?? '';
  const notiz = eigeneNotiz ? `\n${fuelle(T.zurueck.nachrichtNotiz, { notiz: eigeneNotiz })}` : '';
  const text = `${nachricht(stand, name, umschlag.done === 1)}${notiz}`;
  const ganz = `${text}\n${link}`;
  const apple = istApple({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints });
  teil.wege.dataset.link = link;
  teil.wege.dataset.text = ganz;
  teil.whatsapp.href = `https://wa.me/?text=${encodeURIComponent(ganz)}`;
  teil.sms.href = smsAdresse(ganz, apple);
  teil.status.textContent = '';
  teil.selbst.hidden = true;
  if (art === 'weg') {
    const adresse = wegAdresse({ weg: zustand.kw, nachricht: text, link, betreff: fuelle(T.zurueck.betreff, { liste: stand.n }), apple });
    if (adresse) {
      teil.wege.hidden = true;
      location.href = adresse;
      return;
    }
  }
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ text: ganz });
      return;
    } catch (fehler) {
      if (fehler?.name === 'AbortError') return;
    }
  }
  teil.wege.hidden = false;
  teil.wege.querySelector('a, button')?.focus();
}
teil.senden.addEventListener('click', () => { senden('weg'); });
teil.andere.addEventListener('click', () => { senden('andere'); });

teil.kopieren.addEventListener('click', async () => {
  const text = teil.wege.dataset.text ?? '';
  try {
    await navigator.clipboard.writeText(text);
    teil.status.textContent = T.zurueck.kopiert;
  } catch {
    teil.status.textContent = T.zurueck.nichtKopiert;
    teil.selbst.value = text;
    teil.selbst.hidden = false;
    teil.selbst.select();
  }
});

// ---- Liste aus diesem Browser entfernen ----------------------------------------------------------------------------

teil.entfernen.addEventListener('click', () => {
  try { localStorage.removeItem(PRAEFIX + zustand.listId); } catch { /* ohne Speicher steht nichts da */ }
  wachLoesen();
  zeigeHinweis(T.entfernt);
});

// ---- Zweiter Tab: neuere Fassung über das storage-Ereignis ------------------------------------------------------

window.addEventListener('storage', (ereignis) => {
  if (!zustand || ereignis.key !== PRAEFIX + zustand.listId || ereignis.newValue === null) return;
  let neu = null;
  try { neu = datensatzPruefen(JSON.parse(ereignis.newValue), zustand.listId); } catch { return; }
  if (!neu) return;
  const jetzt = standVon();
  if (neu.stand.rev > jetzt.rev || (neu.stand.rev === jetzt.rev && neu.stand.t > jetzt.t)) {
    zustand.wartet = neu;
    kopf.neuer.hidden = false;
  } else {
    // Dieselbe Fassung, Häkchen aus dem anderen Tab: still übernehmen.
    zustand.datensatz = neu;
    zeigeListe();
  }
});
kopf.neuerKnopf.addEventListener('click', () => {
  if (!zustand?.wartet) return;
  zustand.datensatz = zustand.wartet;
  zustand.wartet = null;
  kopf.neuer.hidden = true;
  zeigeListe();
  kopf.titel.closest('h1')?.scrollIntoView({ block: 'start' });
});

// ---- Bildschirm anlassen (Screen Wake Lock, wo der Browser es kann) -------------------------------------------

let sperre = null;
async function wachHalten() {
  const soll = Boolean(zustand?.datensatz.wach) && document.visibilityState === 'visible';
  if (soll && !sperre && 'wakeLock' in navigator) {
    try {
      sperre = await navigator.wakeLock.request('screen');
      sperre.addEventListener('release', () => { sperre = null; });
    } catch { sperre = null; }
  } else if (!soll) await wachLoesen();
}
async function wachLoesen() {
  const alt = sperre;
  sperre = null;
  if (alt) { try { await alt.release(); } catch { /* schon frei */ } }
}
function wachZeigen() {
  kopf.wachZeile.hidden = !('wakeLock' in navigator);
  kopf.wach.setAttribute('aria-checked', String(zustand.datensatz.wach));
  wachHalten();
}
kopf.wach.addEventListener('click', () => {
  frisch();
  zustand.datensatz.wach = !zustand.datensatz.wach;
  speichern();
  wachZeigen();
});
// Nach der Rückkehr in den Tab gibt der Browser die Sperre frei; sie wird neu angefordert.
document.addEventListener('visibilitychange', () => { if (zustand) wachHalten(); });

// ---- QR-Code am Computer (nur bis 1.200 Zeichen, Fehlerkorrektur M) --------------------------------------------

const computer = window.matchMedia('(min-width: 56rem) and (hover: hover) and (pointer: fine)');
async function zeigeQr() {
  teil.qr.hidden = true;
  if (!zustand || !computer.matches) return;
  const adresse = `${BASIS}#${zustand.kodierung}`;
  if (adresse.length > GRENZEN.qrZeichen) return;
  try {
    const { data, size } = encode(adresse, { ecc: 'M', boostEcc: false, border: 0 });
    let pfad = '';
    data.forEach((reihe, y) => reihe.forEach((dunkel, x) => { if (dunkel) pfad += `M${x} ${y}h1v1h-1z`; }));
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `-4 -4 ${size + 8} ${size + 8}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', teil.qrBild.dataset.name);
    const flaeche = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    flaeche.setAttribute('d', pfad);
    flaeche.setAttribute('fill', 'currentColor');
    svg.append(flaeche);
    teil.qrBild.replaceChildren(svg);
    teil.qr.hidden = false;
    dienstMerken();
  } catch { teil.qr.hidden = true; }
}
computer.addEventListener('change', () => { zeigeQr(); zeigeAppOeffnen(); });

// ---- „In FoodAsu öffnen“ in der Liste (AP-113, Vorgabe 6.4) ----------------------------------------------------

// Gebaut wie auf der kurzen Seite zum Umschlag h: dieselbe https-Adresse samt Teil hinter dem # (location.href); wo
// die App installiert und mit foodasu.com verknüpft ist (iPhone Universal Links), öffnet sie die App. In
// Android-Browsern eine intent-Adresse mit derselben Adresse und der Seite als Rückfall (AP-114, Begründung in
// src/skripte/teilen/app_oeffnen.mjs). Nur in der Ansicht einer Liste und nicht am Computer: Dort gibt es keine App,
// dafür den QR-Code.
const appAdresse = () => oeffnenAdresse({ basis: BASIS, href: location.href, hash: location.hash, userAgent: navigator.userAgent });
function zeigeAppOeffnen() {
  teil.appOeffnen.href = appAdresse();
  teil.appOeffnen.hidden = !zustand || computer.matches;
}

// ---- Ohne Netz nach dem ersten Öffnen (Service Worker nur für /l/) ---------------------------------------------

// Der Service Worker (public/l/sw.js) speichert nur die eigenen Dateien der Seite; nie etwas aus dem #.
let dienst = null;
function dienstMerken() {
  if (!dienst?.active) return;
  const eigene = new Set([new URL('/l/', location.href).href]);
  for (const eintrag of performance.getEntriesByType('resource')) {
    const adresse = new URL(eintrag.name);
    if (adresse.origin !== location.origin) continue;
    adresse.hash = '';
    eigene.add(adresse.href);
  }
  dienst.active.postMessage({ art: 'merken', dateien: [...eigene] });
}
function dienstAnmelden() {
  if (!('serviceWorker' in navigator) || dienst) return;
  navigator.serviceWorker.register('/l/sw.js', { scope: '/l/' })
    .then(() => navigator.serviceWorker.ready)
    .then((anmeldung) => {
      dienst = anmeldung;
      if (document.readyState === 'complete') dienstMerken();
      else window.addEventListener('load', dienstMerken, { once: true });
    })
    .catch(() => { /* ohne Service Worker geht die Seite nur mit Netz */ });
}

// ---- Start ---------------------------------------------------------------------------------------------------

wurzel.querySelector('[data-l-ohne-skript]')?.remove();
altesEntfernen(jetztSek());
window.addEventListener('hashchange', () => { oeffnen(); });
oeffnen().finally(() => { wurzel.dataset.bereit = '1'; });
