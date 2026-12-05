// Prüflogik für den JavaScript-Kern der Seite /l/ mit den gemeinsamen Testfällen von App und Website (Aufbau in
// docs/Teilen_Format.md der App, Abschnitt 8). Reines ES-Modul ohne Node-Module: läuft in Node
// (tools/teilen_pruefen.mjs, npm run pruefen) und im Browser (tools/teilen_browser.mjs). Alle Fälle außer der Art
// "liste" und "uebernehmen" (nur Kern), jeder einmal mit DecompressionStream/CompressionStream und einmal mit fflate:
// umschlag, lesen, zusammenfuehren, aufraeumen, haekchen, profil, notiz (seit AP-114) und reihenfolge.
import { lesen, schreiben, setzeWeg, letzterWeg, stromMoeglich } from '../../src/skripte/teilen/kodierung.mjs';
import { umschlagLesen, umschlagText, neueKennung, istKennung, KENNUNG_BYTE, base64urlLesen, base64urlSchreiben } from '../../src/skripte/teilen/umschlag.mjs';
import { aufraeumen, haekchen, obenNotiz, profilVergleich, standBegrenzen, umschlagBegrenzen, zusammenfuehren } from '../../src/skripte/teilen/zusammenfuehren.mjs';
import { zeitBegrenzen, zeitNach } from '../../src/skripte/teilen/umschlag.mjs';
import { mengeText, ordnen } from '../../src/skripte/teilen/anzeige.mjs';
import { intentLesen, oeffnenAdresse } from '../../src/skripte/teilen/app_oeffnen.mjs';
import { GRENZE_ADRESSE, istApple, smsAdresse, wegAdresse, wegAus } from '../../src/skripte/teilen/zurueck_wege.mjs';
import { WEGE } from '../../src/skripte/teilen/umschlag.mjs';

// Gleich nach Inhalt: Reihenfolge der Felder eines Objekts zählt nicht, die einer Liste schon.
export function gleich(x, y) {
  if (x === y) return true;
  if (typeof x !== typeof y || x === null || y === null || typeof x !== 'object') return false;
  if (Array.isArray(x) !== Array.isArray(y)) return false;
  if (Array.isArray(x)) return x.length === y.length && x.every((wert, nummer) => gleich(wert, y[nummer]));
  const schluesselX = Object.keys(x).sort();
  const schluesselY = Object.keys(y).sort();
  return gleich(schluesselX, schluesselY) && schluesselX.every((schluessel) => gleich(x[schluessel], y[schluessel]));
}

// Stand: Einträge als Menge nach entryId (Format 4: die Reihenfolge zählt beim Vergleich nicht).
const standGleich = (x, y) => {
  if (x === null || y === null) return x === y;
  const ordne = (stand) => ({ ...stand, e: [...stand.e].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)) });
  return gleich(ordne(x), ordne(y));
};

const kurz = (wert) => { const text = JSON.stringify(wert); return text.length > 400 ? `${text.slice(0, 400)} …` : text; };
// Ein gelesener Umschlag so, wie die Seite ihn schreibt (Kurzform, Format 3.2), als JSON zum Vergleich mit dem Fall.
const draht = (umschlag) => (umschlag ? JSON.parse(umschlagText(umschlag)) : null);

async function pruefeFall(fall, weg, befunde, app) {
  const melde = (text) => befunde.push(`${weg}: ${fall.art} „${fall.name}“: ${text}`);
  if (fall.art === 'umschlag') {
    const gelesen = await lesen(fall.kodierung, weg);
    if (!gelesen.umschlag || !gleich(draht(gelesen.umschlag), fall.json)) return melde(`Entpacken ergibt ${kurz(gelesen)}`);
    if (umschlagText(gelesen.umschlag) !== fall.text) melde(`als Text ${umschlagText(gelesen.umschlag)}, erwartet ${fall.text}`);
    // Eigener Rundlauf: packen und wieder entpacken (Byte für Byte gleich packt nur der Kern auf der JVM).
    const neu = await schreiben(gelesen.umschlag, weg);
    const zurueck = await lesen(neu, weg);
    if (!gleich(draht(zurueck.umschlag), fall.json)) melde(`Rundlauf packen/entpacken ergibt ${kurz(zurueck)}`);
    return;
  }
  if (fall.art === 'lesen') {
    const gelesen = await lesen(fall.kodierung, weg);
    if (fall.erwartet.fehler) {
      if (gelesen.fehler !== fall.erwartet.fehler) melde(`Fehler ${fall.erwartet.fehler} erwartet, gefunden ${kurz(gelesen)}`);
    } else if (!gleich(draht(gelesen.umschlag), fall.erwartet.json)) melde(`erwartet ${kurz(fall.erwartet.json)}, gefunden ${kurz(gelesen)}`);
    return;
  }
  if (fall.art === 'zusammenfuehren') {
    let stand = fall.stand;
    for (const [nummer, schritt] of fall.schritte.entries()) {
      const gelesen = umschlagLesen(schritt.umschlag);
      if (!gelesen.umschlag) return melde(`Schritt ${nummer + 1}: Umschlag nicht lesbar (${gelesen.fehler})`);
      const aus = zusammenfuehren(stand, gelesen.umschlag);
      if (schritt.fehler) {
        if (aus.fehler !== schritt.fehler) return melde(`Schritt ${nummer + 1}: Fehler ${schritt.fehler} erwartet, gefunden ${kurz(aus.fehler ?? aus.ergebnis)}`);
        continue;
      }
      if (aus.fehler) return melde(`Schritt ${nummer + 1}: unerwarteter Fehler ${aus.fehler}`);
      if (!gleich(aus.ergebnis, schritt.ergebnis)) melde(`Schritt ${nummer + 1}: Ergebnis ${kurz(aus.ergebnis)}, erwartet ${kurz(schritt.ergebnis)}`);
      stand = aus.stand;
    }
    if (!standGleich(stand, fall.erwartet)) melde(`Stand ${kurz(stand)}, erwartet ${kurz(fall.erwartet)}`);
    return;
  }
  if (fall.art === 'aufraeumen') {
    const stand = aufraeumen(fall.stand, fall.jetzt);
    if (!standGleich(stand, fall.erwartet)) melde(`Stand ${kurz(stand)}, erwartet ${kurz(fall.erwartet)}`);
    return;
  }
  if (fall.art === 'haekchen') {
    const umschlag = haekchen(fall.stand, fall.ich, fall.name_ich, fall.jetzt);
    if (!gleich(draht(umschlag), fall.erwartet)) return melde(`Umschlag ${kurz(draht(umschlag))}, erwartet ${kurz(fall.erwartet)}`);
    // Den gebauten Umschlag packt die Seite und liest ihn selbst wieder (wie es die App mit dem Link tut).
    const zurueck = await lesen(await schreiben(umschlag, weg), weg);
    if (!gleich(draht(zurueck.umschlag), fall.erwartet)) melde(`Rundlauf ergibt ${kurz(zurueck)}`);
    return;
  }
  if (fall.art === 'profil') {
    const gelesen = umschlagLesen(fall.umschlag);
    if (!gelesen.umschlag) return melde(`Umschlag nicht lesbar (${gelesen.fehler})`);
    const ergebnis = profilVergleich(fall.vorhanden, gelesen.umschlag);
    if (ergebnis !== fall.erwartet) melde(`${ergebnis}, erwartet ${fall.erwartet}`);
    return;
  }
  if (fall.art === 'notiz') {
    // Welche Notiz oben steht (Format 5.4b, AP-114): für ich die neueste einer anderen Person, nur mit Text.
    const oben = obenNotiz(fall.stand, fall.ich);
    if (!gleich(oben, fall.erwartet)) melde(`oben ${kurz(oben)}, erwartet ${kurz(fall.erwartet)}`);
    return;
  }
  if (fall.art === 'reihenfolge') {
    // Reihenfolge in der Gruppe wie in der App (Schlüssel des Namens, dann ordnung); "app" nennt eine bekannte
    // Abweichung durch das Lexikon der App, die Seite zeigt "erwartet".
    const { gruppen } = ordnen({ sv: 0, e: fall.eintraege }, app);
    const ist = gruppen.map((gruppe) => [gruppe.kennung, gruppe.eintraege.map((eintrag) => eintrag[0])]);
    if (!gleich(ist, fall.erwartet)) melde(`Reihenfolge ${kurz(ist)}, erwartet ${kurz(fall.erwartet)}`);
    return;
  }
  melde('unbekannte Art');
}

// Prüft alle Fälle auf beiden Wegen; Ergebnis { zahlen: {weg: {art: [bestanden, gesamt]}}, befunde }.
export async function pruefeTestfaelle(daten, app) {
  const befunde = [];
  const zahlen = {};
  if (daten.format !== 1 || !Array.isArray(daten.faelle)) befunde.push('Testfälle: Format 1 mit Liste "faelle" erwartet');
  if (!stromMoeglich()) befunde.push('Node kann DecompressionStream("deflate-raw") nicht (Node 21.2 oder neuer nötig)');
  // "liste" und "uebernehmen" gelten nur für den Kern der App (Schicken, Übernehmen in eine Liste).
  const faelle = (daten.faelle ?? []).filter((fall) => fall.art !== 'liste' && fall.art !== 'uebernehmen');
  for (const weg of ['strom', 'bibliothek']) {
    setzeWeg(weg);
    zahlen[weg] = {};
    for (const fall of faelle) {
      const vorher = befunde.length;
      await pruefeFall(fall, weg, befunde, app);
      const zeile = (zahlen[weg][fall.art] ??= [0, 0]);
      zeile[1] += 1;
      if (befunde.length === vorher) zeile[0] += 1;
    }
    if (letzterWeg !== weg) befunde.push(`${weg}: Entpackt wurde über „${letzterWeg}“`);
  }
  setzeWeg('auto');
  // Bytes nach dem Ende des DEFLATE-Stroms: Der Kern (zlib) überliest sie; die Seite (ohne festen Weg) auch.
  {
    const liste = (daten.faelle ?? []).find((fall) => fall.art === 'umschlag' && fall.json?.k === 'l');
    if (liste) {
      const roh = base64urlLesen(liste.kodierung.slice(1));
      const mitRest = '1' + base64urlSchreiben(new Uint8Array([...roh, 1, 2, 3]));
      const gelesen = await lesen(mitRest);
      if (!gleich(draht(gelesen.umschlag), liste.json)) befunde.push(`auto: Bytes nach dem Ende des DEFLATE-Stroms ergeben ${kurz(gelesen)}`);
    }
  }
  // Kennungen aus der kryptografischen Zufallsquelle: Länge nach Format 1, gültig, verschieden.
  const autoren = Array.from({ length: 200 }, () => neueKennung(KENNUNG_BYTE.autor));
  if (!autoren.every((id) => id.length === 6 && istKennung(id)) || new Set(autoren).size < 199) befunde.push('Kennungen: authorId nicht 6 Zeichen oder nicht zufällig');
  if (neueKennung(KENNUNG_BYTE.liste).length !== 16 || neueKennung(KENNUNG_BYTE.eintrag).length !== 6) befunde.push('Kennungen: listId 16, entryId 6 Zeichen erwartet');
  // Anzeige der Menge wie in der App (Beispiele aus den Kommentaren von ListQuantities und ListUnits der App).
  const MENGEN = [
    [3, null, '3'], [1.5, null, '1,5'], [0.25, null, '0,25'], [0.125, 'l', '0,125 l'], [500, 'g', '500 g'],
    [1500, 'g', '1,5 kg'], [1125, 'g', '1,125 kg'], [1000, 'ml', '1 l'], [999, 'ml', '999 ml'], [2, 'Dose', '2 Dosen'],
    [1, 'Dose', '1 Dose'], [3, 'Zehe', '3 Zehen'], [2, 'Glas', '2 Gläser'], [2, 'EL', '2 EL'], [0.5, 'kg', '0,5 kg'],
    [0.0001, null, '0,001'], [1.0005, null, '1,001'], [0.30000000000000004, null, '0,3'], [2, 'Msp.', '2 Msp.'],
    [2, 'Unbekannt', '2 Unbekannt'], [null, 'g', null], [0, null, null], [-1, null, null], [12.3456, 'kg', '12,346 kg'],
  ];
  for (const [menge, einheit, soll] of MENGEN) {
    const ist = mengeText(menge, einheit, app)?.replace('\u00a0', ' ') ?? null;
    if (ist !== soll) befunde.push(`Anzeige: Menge ${menge} ${einheit ?? ''} als „${ist}“, erwartet „${soll}“`);
  }
  zahlen.anzeige = MENGEN.length;
  // „In FoodAsu öffnen“ (AP-114): in Android-Browsern eine intent-Adresse, aus der Android (Intent.parseUri: Daten vor
  // dem letzten #, Schema aus scheme=) die https-Adresse von foodasu.com samt Teil hinter dem # liest, mit dem Paket der
  // App und der geöffneten Seite als Rückfall; sonst location.href. Kodierungen aus den Testfällen.
  const oeffnen = [];
  const listen = (daten.faelle ?? []).filter((fall) => fall.art === 'umschlag' && fall.kodierung).map((fall) => fall.kodierung);
  const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
  const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const LAPTOP_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
  for (const kodierung of listen.slice(0, 3)) {
    for (const host of ['https://foodasu.com', 'https://www.foodasu.com', 'http://localhost:4321']) {
      const href = `${host}/l/#${kodierung}`;
      const werte = { basis: 'https://foodasu.com/l/', href, hash: `#${kodierung}` };
      const android = oeffnenAdresse({ ...werte, userAgent: ANDROID_UA });
      const gelesen = intentLesen(android);
      const soll = `intent://foodasu.com/l/#${kodierung}#Intent;scheme=https;package=at.tonc.einkauf;S.browser_fallback_url=${encodeURIComponent(href)};end`;
      oeffnen.push([android === soll, `Android von ${host}: ${android.slice(0, 120)}`]);
      oeffnen.push([gelesen?.daten === `https://foodasu.com/l/#${kodierung}` && gelesen.paket === 'at.tonc.einkauf' && gelesen.rueckfall === href, `Android liest ${kurz(gelesen)}`]);
      for (const userAgent of [IPHONE_UA, LAPTOP_UA, '']) oeffnen.push([oeffnenAdresse({ ...werte, userAgent }) === href, `ohne Android (${userAgent.slice(13, 30) || 'leer'}) bleibt location.href`]);
    }
  }
  // Teil hinter dem # mit anderen Zeichen als base64url: die Daten ohne Fragment (kein zweites # vor #Intent;).
  const schief = oeffnenAdresse({ basis: 'https://foodasu.com/l/', href: 'https://foodasu.com/l/#a#b', hash: '#a#b', userAgent: ANDROID_UA });
  oeffnen.push([intentLesen(schief)?.daten === 'https://foodasu.com/l/' && intentLesen(schief)?.rueckfall === 'https://foodasu.com/l/#a#b', `schiefer Teil hinter dem #: ${schief}`]);
  if (listen.length === 0) oeffnen.push([false, 'keine Kodierung in den Testfällen']);
  for (const [gut, text] of oeffnen) if (!gut) befunde.push(`Öffnen in der App: ${text}`);
  // Weg zum Zurückschicken (AP-122): Feld kw im Umschlag l (nur wa, sms, mail, tg; sonst fällt es beim Lesen weg,
  // geschrieben am Ende), Adressen der vier Wege, Rückfall auf WhatsApp, Grenze für Telegram, Erkennung des iPhones.
  const wege = [];
  const vorlage = (daten.faelle ?? []).find((fall) => fall.art === 'umschlag' && fall.json?.k === 'l')?.json;
  if (vorlage) {
    for (const kw of [...WEGE, 'x', 'WA', '', 1, null, ['wa'], { wa: 1 }]) {
      const gelesen = umschlagLesen({ ...vorlage, kw });
      const soll = WEGE.includes(kw);
      wege.push([gelesen.umschlag && (soll ? gelesen.umschlag.kw === kw : !('kw' in gelesen.umschlag)), `kw ${JSON.stringify(kw)} beim Lesen ${soll ? 'behalten' : 'weggelassen'}: ${String(gelesen.umschlag?.kw)}`]);
      const text = gelesen.umschlag ? umschlagText(gelesen.umschlag) : '';
      wege.push([soll ? text.endsWith(`,"kw":"${kw}"}`) : !text.includes('"kw"'), `kw ${JSON.stringify(kw)} beim Schreiben ${soll ? 'am Ende' : 'nicht'}: …${text.slice(-24)}`]);
      wege.push([wegAus(kw) === (soll ? kw : 'wa'), `wegAus(${JSON.stringify(kw)}) = ${wegAus(kw)}`]);
    }
    const ohne = umschlagLesen(vorlage).umschlag;
    wege.push([ohne && !('kw' in ohne) && umschlagText(ohne) === umschlagText({ ...ohne, kw: 'zz' }), 'ohne kw und mit unbekanntem kw gleicher Text wie bisher']);
  } else wege.push([false, 'kein Umschlag l in den Testfällen']);
  const nachricht = 'Mama hat „Wocheneinkauf“ erledigt (3 von 4, nicht bekommen: Kaffee).\nNotiz: Butter & Brot? 50 %';
  const link = `https://foodasu.com/l/#${listen[0] ?? '1abc'}`;
  const ganz = `${nachricht}\n${link}`;
  const betreff = 'Einkaufsliste „Wocheneinkauf“';
  const teile = (adresse, vor) => (adresse?.startsWith(vor) ? Object.fromEntries(adresse.slice(vor.length).split('&').map((teil) => teil.split('=')).map(([name, wert]) => [name, decodeURIComponent(wert ?? '')])) : null);
  for (const weg of [undefined, null, 'wa', 'xx']) {
    const adresse = wegAdresse({ weg, nachricht, link, betreff });
    wege.push([teile(adresse, 'https://wa.me/?')?.text === ganz, `Weg ${weg}: WhatsApp ${adresse?.slice(0, 40)}`]);
  }
  for (const apple of [true, false]) {
    const adresse = wegAdresse({ weg: 'sms', nachricht, link, betreff, apple });
    const vor = apple ? 'sms:&' : 'sms:?';
    wege.push([teile(adresse, vor)?.body === ganz && adresse === smsAdresse(ganz, apple), `SMS ${apple ? 'iPhone' : 'sonst'}: ${adresse?.slice(0, 30)}`]);
  }
  const mail = teile(wegAdresse({ weg: 'mail', nachricht, link, betreff }), 'mailto:?');
  wege.push([mail?.subject === betreff && mail?.body === ganz.replaceAll('\n', '\r\n'), `E-Mail: Betreff „${mail?.subject}“, Text mit CRLF`]);
  const tg = teile(wegAdresse({ weg: 'tg', nachricht, link, betreff }), 'https://t.me/share/url?');
  wege.push([tg?.url === link && tg?.text === nachricht, `Telegram: url ${tg?.url?.slice(0, 30)}, text ohne Link`]);
  // Längster erlaubter Link (Kodierung 8.192 Zeichen): WhatsApp, SMS, E-Mail ja; Telegram nein (Rückfall).
  const lang = `https://foodasu.com/l/#1${'A'.repeat(8191)}`;
  for (const weg of ['wa', 'sms', 'mail']) wege.push([wegAdresse({ weg, nachricht, link: lang, betreff }) !== null, `langer Link: ${weg} geht`]);
  wege.push([wegAdresse({ weg: 'tg', nachricht, link: lang, betreff }) === null, 'langer Link: Telegram null (Andere App wählen)']);
  const grenze = wegAdresse({ weg: 'tg', nachricht: '', link: `https://foodasu.com/l/#1${'A'.repeat(GRENZE_ADRESSE.tg)}`, betreff });
  wege.push([grenze === null, 'Telegram über 4.000 Zeichen: null']);
  const IPAD_DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
  for (const [werte, soll, name] of [[{ userAgent: IPHONE_UA, maxTouchPoints: 5 }, true, 'iPhone'], [{ userAgent: IPAD_DESKTOP, maxTouchPoints: 5 }, true, 'iPad mit Desktop-Kennung'], [{ userAgent: IPAD_DESKTOP, maxTouchPoints: 0 }, false, 'Mac'], [{ userAgent: LAPTOP_UA, maxTouchPoints: 0 }, false, 'Laptop'], [{ userAgent: ANDROID_UA, maxTouchPoints: 5 }, false, 'Android'], [{}, false, 'leer']]) {
    wege.push([istApple(werte) === soll, `istApple ${name}: ${istApple(werte)}`]);
  }
  for (const [gut, text] of wege) if (!gut) befunde.push(`Wege zum Zurückschicken: ${text}`);
  return { zahlen, befunde, uebersprungen: (daten.faelle ?? []).length - faelle.length, oeffnen: oeffnen.length, wege: wege.length };
}


// ---- Grenzfälle der App (AP-128 in der App, AP-129 hier) -------------------------------------------------------------
// Präparierte Links aus tools/teilen/link_grenzfaelle.json (Kopie von kern/testdaten/teilen/link_grenzfaelle.json der
// App, Herkunft im Kopf der Datei). Die App liest den ganzen Link; die Seite bekommt vom Browser nur den Teil hinter dem
// # von https://foodasu.com/l/. Fälle, die schon an der Adresse scheitern (anderer Pfad, Host, http, Abfrage, kein #),
// kann die Seite nicht erreichen (die Adresse führt nicht zu /l/ oder der Server ignoriert die Abfrage): „nur App“.
// Erwartung je Fall wie in der App: „ok“ (gelesen, mit den Werten des Falls) oder der Fehlercode der App.
const SEITE_VOR = 'https://foodasu.com/l/#';
// Seit AP-133 auch Profil-Links der Seite /p/ (Fälle l2_profil_…): dieselbe Regel für `from` und den Namen.
const SEITE_VOR_PROFIL = 'https://foodasu.com/p/#';
const seitenVor = (link) => (link.startsWith(SEITE_VOR) ? SEITE_VOR : link.startsWith(SEITE_VOR_PROFIL) ? SEITE_VOR_PROFIL : null);

export async function pruefeGrenzfaelle(daten) {
  const befunde = [];
  const tabelle = [];
  const zahlen = {};
  if (!Array.isArray(daten.faelle) || daten.faelle.length < 71) befunde.push(`Grenzfälle: mindestens 71 Fälle erwartet, gefunden ${daten.faelle?.length}`);
  for (const weg of ['strom', 'bibliothek']) {
    setzeWeg(weg);
    let gut = 0;
    let alle = 0;
    for (const fall of daten.faelle ?? []) {
      const melde = (text) => befunde.push(`${weg}: Grenzfall „${fall.name}“: ${text}`);
      const vor = seitenVor(fall.link);
      if (vor === null) {
        if (weg === 'strom') tabelle.push([fall.name, fall.erwartet, 'nur App (Adresse)']);
        continue;
      }
      alle += 1;
      const vorher = befunde.length;
      const gelesen = await lesen(fall.link.slice(vor.length), weg);
      const ergebnis = gelesen.fehler ?? 'ok';
      if (weg === 'strom') tabelle.push([fall.name, fall.erwartet, ergebnis]);
      if (ergebnis !== fall.erwartet) melde(`erwartet ${fall.erwartet}, gefunden ${ergebnis}`);
      else if (ergebnis === 'ok') {
        const u = gelesen.umschlag;
        const e = u.e?.[0];
        const sollen = [
          ['eintraege', u.e?.length], ['text', e?.[1]], ['menge', e?.[2]], ['einheit', e?.[3]], ['ean', e?.[12]],
          ['statusBy', e?.[9]], ['contentBy', e?.[11]], ['notizen', u.nt?.length ?? 0], ['namen', Object.keys(u.a).length],
          // L2 (AP-133): bereinigte Texte; Profil: Name und „von“.
          ['listenname', u.k === 'l' ? u.n : undefined], ['absender', u.a[u.by]], ['notiztext', u.nt?.[0]?.[0]],
          ['eintragsnotiz', e?.[4]], ['profilname', u.k === 'p' ? u.n : undefined], ['von', u.k === 'p' ? u.from : undefined],
        ];
        for (const [schluessel, ist] of sollen) {
          if (schluessel in fall && !gleich(ist ?? null, fall[schluessel])) melde(`${schluessel} ${kurz(ist)}, erwartet ${kurz(fall[schluessel])}`);
        }
        // L4 (AP-134, Format 3.6): Fälle mit festem "jetzt", Zeiten nach dem Begrenzen wie ShareTime im Kern.
        if ('jetzt' in fall) {
          const b = umschlagBegrenzen(u, fall.jetzt);
          const zeiten = [
            ['t', b.t], ['statusZeit', b.e?.[0]?.[8]], ['inhaltZeit', b.e?.[0]?.[10]], ['notizZeit', b.nt?.[0]?.[1]],
            ['haekchenZeit', b.s?.[0]?.[2]],
          ];
          if (!zeiten.some(([schluessel]) => schluessel in fall)) melde('L4-Fall ohne Erwartung');
          for (const [schluessel, ist] of zeiten) {
            if (schluessel in fall && ist !== fall[schluessel]) melde(`${schluessel} ${kurz(ist)}, erwartet ${kurz(fall[schluessel])}`);
          }
        }
      }
      if (befunde.length === vorher) gut += 1;
    }
    zahlen[weg] = [gut, alle];
  }
  setzeWeg('auto');
  befunde.push(...pruefeZukunftStand());
  return { zahlen, befunde, tabelle };
}

// L4 (AP-134, Format 3.6) über die Links hinaus: Grenze, eigene Änderung (6.3) und der gespeicherte Stand, wie
// ShareTimeTest im Kern. Gibt Befunde zurück.
export function pruefeZukunftStand() {
  const befunde = [];
  const soll = (name, ist, erwartet) => { if (!gleich(ist, erwartet)) befunde.push(`L4: ${name} ${kurz(ist)}, erwartet ${kurz(erwartet)}`); };
  const jetzt = 1793500000;
  const tag = 86400;
  const groesste = 2 ** 53;
  soll('Grenze genau', zeitBegrenzen(jetzt + tag, jetzt), jetzt + tag);
  soll('Grenze + 1', zeitBegrenzen(jetzt + tag + 1, jetzt), jetzt);
  soll('2^53', zeitBegrenzen(groesste, jetzt), jetzt);
  soll('Vergangenheit', zeitBegrenzen(jetzt - 5, jetzt), jetzt - 5);
  soll('eigene Änderung ohne bisher', zeitNach(jetzt, undefined), jetzt);
  soll('eigene Änderung wie bisher', zeitNach(jetzt, jetzt), jetzt + 1);
  soll('eigene Änderung, Uhr 2 Stunden vor', zeitNach(jetzt, jetzt + 7200), jetzt + 7201);
  soll('eigene Änderung nach 2^53', zeitNach(jetzt, groesste), jetzt + 1);
  const eintrag = (id, statusZeit, inhaltZeit) => [id, 'Milch', null, null, '', 'VORRAT', 0, 'o', statusZeit, 'PaPa01', inhaltZeit, 'PaPa01', null];
  const stand = {
    id: 'ListeAbc12345678', rev: 3, t: groesste, by: 'MaMa01', n: 'Woche', sv: 0, a: { PaPa01: 'Papa' },
    e: [eintrag('EintA1', groesste, jetzt - 20), eintrag('EintB2', jetzt - 10, jetzt - 10)],
    g: { EintC3: groesste, EintD4: jetzt - 40 * tag }, nt: { PaPa01: ['Hallo', groesste] },
  };
  const vorher = JSON.stringify(stand);
  const b = standBegrenzen(stand, jetzt);
  soll('Stand t', b.t, jetzt);
  soll('Stand Einträge', b.e.map((x) => [x[0], x[1], x[8], x[10]]), [['EintA1', 'Milch', jetzt, jetzt - 20], ['EintB2', 'Milch', jetzt - 10, jetzt - 10]]);
  soll('Stand Grabsteine', b.g, { EintC3: jetzt, EintD4: jetzt - 40 * tag });
  soll('Stand Notizen', b.nt, { PaPa01: ['Hallo', jetzt] });
  soll('Stand rev, Namen', [b.rev, b.a], [3, { PaPa01: 'Papa' }]);
  soll('Stand unverändert (Kopie)', JSON.stringify(stand), vorher);
  // Gegenprobe zum Zusammenführen: eine echte spätere Änderung gewinnt nach dem Begrenzen.
  const umschlag = (inhaltZeit, text, rev) => ({
    v: 1, k: 'l', id: 'ListeAbc12345678', t: inhaltZeit, by: 'PaPa01', a: { PaPa01: 'Papa' }, rev, n: 'Woche', sv: 0, full: 1,
    e: [['EintA1', text, null, null, '', 'VORRAT', 0, 'o', inhaltZeit, 'PaPa01', inhaltZeit, 'PaPa01', null]],
  });
  const erst = zusammenfuehren(null, umschlagBegrenzen(umschlag(groesste, 'Bier', 1), jetzt));
  const dann = zusammenfuehren(erst.stand, umschlagBegrenzen(umschlag(jetzt + 5, 'Milch', 2), jetzt + 6));
  soll('echte Änderung gewinnt', dann.stand.e[0][1], 'Milch');
  const ohne = zusammenfuehren(zusammenfuehren(null, umschlag(groesste, 'Bier', 1)).stand, umschlag(jetzt + 5, 'Milch', 2));
  soll('Gegenprobe ohne Begrenzen', ohne.stand.e[0][1], 'Bier');
  return befunde;
}
