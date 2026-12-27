/**
 * 🪶 PIÓRO ODCINKÓW: cała droga od prośby do scenopisu, bez dysku i bez sieci, więc most i próby na żywym modelu chodzą tym samym kodem.
 *
 * Pisane pod mały lokalny model (2026-12-27: teogochi_yay 8B trzy razy z rzędu dał kwestie postaciom, których nie ma, i film krainy przepadł):
 * 1. KSZTAŁT pilnuje schemat JSON w samej Ollamie: miejsca, nastroje, gesty i mówcy to listy zamknięte, więc nie da się ich zmyślić.
 * 2. MIEJSCA filmu krainy rozkłada kod, po kolei, i do każdego daje jedno zdanie historii z kanonu. Model ma je tylko ładnie opowiedzieć.
 * 3. POPRAWKI dotyczą wyłącznie zepsutych linii. Dobrych model nie przepisuje, więc ich nie psuje.
 */
import { slug } from './LupyStada.js';

export const napis = (v) => String(v ?? '').replace(/[<>{}[\]*_#`]/g, '').replace(/\s+/g, ' ').trim().replace(/^["„”“]+|["„”“]+$/g, ''), dwa = (o, p) => ({ pl: napis(o?.pl ?? o?.[`${p}_pl`]), en: napis(o?.en ?? o?.[`${p}_en`]) });
export const wylowJson = (t) => { const s = String(t ?? '').replace(/<think>[\s\S]*?<\/think>/gi, ''), a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; } };

const IMIE_AUTORA = { rezyser: 'Reżyser', kronikarz: 'Kronikarz', aktor: 'Aktor', pionek: 'Pionek' };
/** Film krainy przychodzi jako {sceny: {miejsce: {...}}, puenta: [...]}, a odcinek jako lista scen. Czyste. */
const rozloz = (j) => { if (Array.isArray(j?.sceny)) return j.sceny; const l = Object.entries(j?.sceny ?? {}).map(([miejsce, c]) => ({ kwestie: [], ...c, miejsce })); if (l.length && Array.isArray(j?.puenta)) l.at(-1).kwestie = j.puenta; return l; };
/** Odpowiedź modelu → scenopis w kształcie gry. Zbędne pola giną, a nieznany gest albo zdarzenie po prostu znika. Czyste. */
export function zloz(j, { id, nr, kraina, autor, plan, krok = null }) {
    const film = krok === 'wejscie', fakty = (Array.isArray(j?.fakty) ? j.fakty : []).map((x) => napis(x).slice(0, 200)).filter((x) => x.length >= 10 && !/(?<!\p{L})(the|and|of|is|was)(?!\p{L})/iu.test(x)).slice(0, 3);
    const zna = (o, k) => typeof k === 'string' && Object.hasOwn(o, k), kto = (k) => { const s = slug(k); return zna(plan.glosyPostaci, s) ? s : String(k); };
    return { teoquest: 'scenopis', wersja: 1, id, nr, autor: IMIE_AUTORA[autor] ?? autor, ...(film ? { rodzaj: 'kraina' } : {}), ...(krok ? { krok } : {}), ...(fakty.length ? { fakty } : {}), tytul: dwa(j?.tytul ?? j, 'tytul'), opis: dwa(j?.opis ?? j, 'opis'), kraina,
        sceny: rozloz(j).slice(0, 8).map((c) => { const n = dwa(c?.narrator ?? c, 'narrator'), m = slug(c?.miejsce), z = slug(c?.zdarzenie), w = slug(c?.nastroj); const M = plan.krainy[kraina]?.miejsca ?? {}, strz = !M[m]?.straznik && (c?.kwestie ?? []).some?.((k) => slug(k?.kto) === 'straznik') ? Object.keys(M).find((x) => M[x].straznik) : null; return { miejsce: strz ?? m, nastroj: w, ...(zna(plan.zdarzenia, z) && z !== 'nic' ? { zdarzenie: z } : {}), ...(film ? { opowiesc: (Array.isArray(c?.opowiesc) ? c.opowiesc : []).slice(0, 5).map((o) => dwa(o, 'tekst')) } : n.pl && n.en ? { narrator: n } : {}), kwestie: (Array.isArray(c?.kwestie) ? c.kwestie : []).slice(0, 12).map((k) => ({ kto: kto(k?.kto), ...dwa(k, 'tekst'), ...(zna(plan.gesty, slug(k?.gest)) ? { gest: slug(k.gest) } : {}) })) }; }) };
}
const wstep = ({ plan, kraina, temat, rola, serial }) => { const K = plan.krainy[kraina], lista = (t, x) => (x?.length ? `\n${t}:\n${x.map((y) => `- ${y}`).join('\n')}` : ''); return `Twój wkład: ${rola}.
Kraina: ${K.nazwa.pl} (${K.nazwa.en}), ${K.opis}.${lista('Świat (to jest prawda, nie zmieniaj tego)', serial?.swiat)}${lista('Historia tej krainy', serial?.historia)}${lista('To już się wydarzyło w poprzednich odcinkach, nie zaprzeczaj temu', serial?.fakty)}${serial?.wczesniej ? `\nPoprzedni odcinek tej krainy, na który możesz odpowiedzieć:\n${serial.wczesniej}` : ''}${serial?.zadanie ? `\n\nTEN ODCINEK. ${serial.zadanie.wiedza}\nCo ma się wydarzyć: ${serial.zadanie.co}` : ''}${temat ? `\n${serial ? 'Życzenie Suwerena, wpleć je' : 'Temat od reżysera'}: ${temat}` : ''}`; };
const IMIONA_EN = 'Po angielsku nazywają się: Krzemik = Flintling, Księżycak = Moonling, Morzyk = Tideling, Klepsydrak = Hourglassling';
const JEZYK = `Angielski jest dla ludzi z całego świata: naturalny, żywy, z tym samym żartem, a nie słowo w słowo.`, BEZ = 'Bez przemocy, bez cyfr, bez słów film, odcinek, widz i gracz, bez nazw znanych marek.';
const ogon = (serial, poprzednie) => `${serial?.wzor ? `\n\nTak brzmi dobry tekst (to inna historia, weź z niej tylko sposób mówienia):\n${serial.wzor}` : ''}${poprzednie.length ? `\nTe tytuły już są, wymyśl inny: ${poprzednie.map((o) => `„${o.tytul.pl}”`).join(', ')}.` : ''}`;
/** Miejsca filmu krainy i co w którym opowiedzieć: zdania historii idą po kolei, a ostatnie miejsce bierze resztę. Czyste. */
export function rozpiska(plan, kraina, historia = []) { const m = Object.keys(plan.krainy[kraina].miejsca).slice(0, 4); return m.map((miejsce, i) => ({ miejsce, co: (i === m.length - 1 ? historia.slice(i) : historia.slice(i, i + 1)).join(' ') })); }
/** Kształt odpowiedzi dla Ollamy (JSON Schema). Czyste. */
export function ksztaltOdcinka(plan, kraina, krok) {
    const K = plan.krainy[kraina], film = krok === 'wejscie', t = { type: 'string' }, z = (o) => ({ type: 'string', enum: Object.keys(o) }), ob = (p) => ({ type: 'object', properties: p, required: Object.keys(p) }), l = (items, minItems, maxItems) => ({ type: 'array', items, minItems, maxItems }), dw = ob({ pl: t, en: t });
    const mowia = Object.keys(plan.glosyPostaci).filter((k) => k !== 'straznik' || Object.values(K.miejsca).some((m) => m.straznik)), kwestia = ob({ kto: { type: 'string', enum: film ? mowia.filter((k) => k !== 'straznik') : mowia }, pl: t, en: t, gest: z(plan.gesty) }), glowa = { tytul: dw, opis: dw };
    return film ? ob({ ...glowa, sceny: ob(Object.fromEntries(rozpiska(plan, kraina).map((r) => [r.miejsce, ob({ nastroj: z(plan.nastroje), zdarzenie: z(plan.zdarzenia), opowiesc: l(dw, 2, 2) })]))), puenta: l(kwestia, 2, 3), fakty: l(t, 1, 2) })
        : ob({ ...glowa, sceny: l(ob({ miejsce: z(K.miejsca), nastroj: z(plan.nastroje), zdarzenie: z(plan.zdarzenia), kwestie: l(kwestia, 3, 4) }), 2, 3), fakty: l(t, 1, 2) });
}
function promptFilmu({ plan, kraina, temat, poprzednie, rola, serial }) {
    const F = plan.filmKrainy, l = (o) => Object.entries(o).map(([k, v]) => `${k} (${typeof v === 'string' ? v : v.opis})`).join('; ');
    return `Napisz krótki film o krainie z gry TeoQuest: Wyprawa we Mgłę. Opowiada narrator, a kamera pokazuje miejsca. Gracz obejrzy go tuż przed wejściem do tej krainy.
${wstep({ plan, kraina, temat, rola, serial: serial && { ...serial, historia: [] } })}

SCENY, dokładnie w tej kolejności. W każdej narrator mówi DWA krótkie zdania (każde do ${F.znakow - 16} znaków). Nie przepisuj podanej treści, tylko opowiedz ją własnymi słowami, jednym konkretnym obrazem i z odrobiną humoru:
${rozpiska(plan, kraina, serial?.historia).map((r, i) => `${i + 1}. "${r.miejsce}" (${plan.krainy[kraina].miejsca[r.miejsce].opis}): ${r.co}`).join('\n')}

PUENTA: dwie albo trzy krótkie kwestie bohaterów, którzy właśnie tu przyszli i to widzą. Każda odpowiada na poprzednią, ostatnia jest zabawna albo czuła. Mówią jak mali podróżnicy, bez słów technicznych. Każda do ${plan.znakow - 20} znaków.
Bohaterowie: ${Object.entries(serial?.postacie ?? plan.glosyPostaci).filter(([k]) => k !== 'straznik').map(([k, v]) => `${k}: ${v.replace(/\.$/, '')}`).join('; ')}.
${IMIONA_EN}.

- "tytul": od ${plan.tytul[0]} do ${plan.tytul[1]} znaków, konkretny i ciekawy. "opis": jedno zdanie, które zachęca, a nie zdradza końca (do ${plan.opis[1] - 20} znaków)
- "nastroj": ${l(plan.nastroje)}
- "zdarzenie": ${l(plan.zdarzenia)}
- "gest": ${l(plan.gesty)}
- "fakty": jedno albo dwa zdania po polsku: co jest teraz prawdą w tej historii (tylko po polsku)
Po polsku pisz poprawnie i prosto: krótkie zdania, zwykłe słowa, bez „ech”, „szeptów” i „tajemnic” na każdym kroku.
${JEZYK} ${BEZ}${ogon(serial, poprzednie)}`;
}
/** Prośba do modelu. `serial` = {krok, zadanie, historia, swiat, fakty, wczesniej, wzor}: wszystko, co Stado musi wiedzieć, żeby historia się zgadzała. */
export function promptOdcinka({ plan, kraina, temat, poprzednie, rola, serial = null }) {
    if (serial?.krok === 'wejscie') return promptFilmu({ plan, kraina, temat, poprzednie, rola, serial });
    const K = plan.krainy[kraina], l = (o) => Object.entries(o).map(([k, v]) => `${k} (${typeof v === 'string' ? v : v.opis})`).join('; '), strz = Object.values(K.miejsca).some((m) => m.straznik), g = Object.entries(plan.glosyPostaci).filter(([k]) => k !== 'straznik' || strz);
    return `Napisz krótki odcinek serialu z gry TeoQuest: Wyprawa we Mgłę. Czwórka małych Teogochi idzie przez wyspy we mgle.
${wstep({ plan, kraina, temat, rola, serial })}

Bohaterowie: ${g.map(([k, v]) => `${k}: ${(serial?.postacie?.[k] ?? v).replace(/\.$/, '')}`).join('; ')}.
${IMIONA_EN}${strz ? ', Strażnik Głazu = Boulder Guardian. Strażnik mówi tylko w miejscu „most”' : ''}.

Oddaj SAM JSON:
- "sceny": 2 albo 3, w każdej 3 albo 4 kwestie, mówi co najmniej dwoje
- "kwestie": krótkie, żywe, każda do ${plan.znakow - 20} znaków; każda odpowiada na poprzednią
- "miejsce" jedno z: ${l(K.miejsca)}
- "nastroj" jeden z: ${l(plan.nastroje)}
- "zdarzenie" jedno z: ${l(plan.zdarzenia)}
- "gest" jeden z: ${l(plan.gesty)}
- "tytul": od ${plan.tytul[0]} do ${plan.tytul[1]} znaków, "opis": jedno zdanie, które zachęca, a nie zdradza końca (do ${plan.opis[1] - 20} znaków)${serial ? '\n- "fakty": jedno albo dwa zdania po polsku: co po tym odcinku jest prawdą w tej historii' : ''}
${JEZYK}
Budowa: jedna konkretna rzecz się dzieje, z niej wynika następna, a na końcu jest puenta. Konkret zamiast nastroju: „kwiaty czekały do południa”, a nie „echo przyszłości”. ${BEZ}${ogon(serial, poprzednie)}`;
}
/** Wszystkie wypowiedziane zdania z numerami: na nich pracuje korekta. */
export const linie = (s) => s.sceny.flatMap((c) => [...(c.narrator ? [{ kto: 'narrator', o: c.narrator }] : []), ...(c.opowiesc ?? []).map((o) => ({ kto: 'narrator', o })), ...c.kwestie.map((k) => ({ kto: k.kto, o: k }))]).map((x, i) => ({ nr: i + 1, ...x }));
export const promptKorekty = ({ scenopis, historia, fakty }) => `Sprawdź tekst krótkiego odcinka, linia po linii. Szukasz TYLKO trzech rzeczy: błędów językowych po polsku, nienaturalnego angielskiego i sprzeczności z faktami.
Fakty:\n${[...historia, ...fakty].map((x) => `- ${x}`).join('\n')}

Tekst:\n${linie(scenopis).map((x) => `${x.nr}. ${x.kto}\n   PL: ${x.o.pl}\n   EN: ${x.o.en}`).join('\n')}

Oddaj SAM JSON: {"poprawki":[{"nr":1,"dlaczego":"","pl":"cała linia po polsku","en":"cała linia po angielsku"}]}. Najwyżej pięć, tylko te naprawdę potrzebne. Sprawdź odmianę („tysiące ciem”, a nie „tysiące ćmy”), rodzaj i zgodność orzeczenia („jedna z nich wydaje się smutna”), literówki i zbędne słowa. Nie zmieniaj żartów ani sensu. Gdy wszystko jest dobrze: {"poprawki":[]}`;
export const ksztaltKorekty = (scenopis) => ({ type: 'object', required: ['poprawki'], properties: { poprawki: { type: 'array', maxItems: 5, items: { type: 'object', required: ['nr', 'dlaczego', 'pl', 'en'], properties: { nr: { type: 'integer', enum: linie(scenopis).map((x) => x.nr) }, dlaczego: { type: 'string' }, pl: { type: 'string' }, en: { type: 'string' } } } } } });
/** Poprawki wchodzą pojedynczo i tylko te, po których tekst dalej przechodzi zasady. Czyste. */
export function wnies(scenopis, poprawki, bledy) {
    let s = structuredClone(scenopis); const co = []; for (const p of (Array.isArray(poprawki) ? poprawki : []).slice(0, 5)) { const n = structuredClone(s), x = linie(n).find((y) => y.nr === Number(p?.nr)), pl = napis(p?.pl), en = napis(p?.en); if (!x || !pl || !en || (pl === x.o.pl && en === x.o.en)) continue; const bylo = { pl: x.o.pl, en: x.o.en }; Object.assign(x.o, { pl, en }); if (bledy(n).length) continue; s = n; co.push({ nr: x.nr, bylo, jest: { pl, en }, dlaczego: napis(p.dlaczego).slice(0, 160) }); }
    return { scenopis: s, poprawki: co };
}
/** Dialog do przeczytania w Izbie: polski, a pod nim angielski. Czyste. */
export const dialog = (s, imiona = {}) => s.sceny.flatMap((c) => [...(c.narrator ? [`Narrator: ${c.narrator.pl} / ${c.narrator.en}`] : []), ...(c.opowiesc ?? []).map((o) => `Narrator: ${o.pl} / ${o.en}`), ...c.kwestie.map((k) => `${imiona[k.kto] ?? k.kto}: ${k.pl} / ${k.en}`)]).join('\n');
export const dialogPL = (s) => linie(s).map((x) => `${IMIONA[x.kto] ?? 'Narrator'}: ${x.o.pl}`).join('\n');
export const IMIONA = { krzemik: 'Krzemik', ksiezycak: 'Księżycak', morzyk: 'Morzyk', klepsydrak: 'Klepsydrak', straznik: 'Strażnik' };


/** Linie, których dotyczą błędy: „scena 2, kwestia 1: …”, „tytuł, wersja en: …”. Czyste. */
export function zepsuteLinie(s, bledy) {
    const w = new Map(), wszystkie = [{ nr: 'tytul', kto: 'tytuł', o: s.tytul }, { nr: 'opis', kto: 'opis', o: s.opis }, ...linie(s).map((x) => ({ ...x, nr: String(x.nr) }))], nrSceny = s.sceny.map((c) => linie({ sceny: [c] }).length), od = (i) => nrSceny.slice(0, i).reduce((a, b) => a + b, 0); let reszta = 0;
    for (const b of bledy) {
        const m = /^scena (\d+), (narrator|opowiesc (\d+)|kwestia (\d+))(?:, wersja \w+)?:/.exec(b), g = /^(tytuł|opis)(?:, wersja \w+)?:/.exec(b); let nr = null;
        if (g) nr = g[1] === 'tytuł' ? 'tytul' : 'opis'; else if (m) { const c = s.sceny[m[1] - 1], przed = c?.narrator ? 1 : 0; nr = String(od(m[1] - 1) + (m[3] ? przed + +m[3] : m[4] ? przed + (c?.opowiesc?.length ?? 0) + +m[4] : 1)); }
        const x = nr && wszystkie.find((y) => y.nr === nr); if (!x) { reszta++; continue; } w.set(nr, { ...x, bledy: [...(w.get(nr)?.bledy ?? []), b.replace(/^.*?: /, (t) => (/wersja (\w+)/.exec(t)?.[1] ? `${/wersja (\w+)/.exec(t)[1]}: ` : ''))] });
    }
    return { linie: [...w.values()], reszta };
}
const promptNaprawy = (l, plan) => `Popraw te linie z krótkiego serialu dla dzieci i dorosłych. Zachowaj sens i żart, zmień tylko to, co opisuje błąd. Gdy linia jest za długa, skróć ją wyraźnie, a nie o jedno słowo (kwestia do ${plan.znakow - 20} znaków).
${l.map((x) => `${x.nr} (${x.kto})\n   PL: ${x.o.pl}\n   EN: ${x.o.en}\n   BŁĄD: ${x.bledy.join('; ')}`).join('\n')}

${IMIONA_EN}. Oddaj SAM JSON: {"poprawki":[{"nr":"","pl":"cała linia po polsku","en":"cała linia po angielsku"}]}, po jednej poprawce na każdą z tych linii.`;
const ksztaltNaprawy = (l) => ({ type: 'object', required: ['poprawki'], properties: { poprawki: { type: 'array', minItems: l.length, maxItems: l.length, items: { type: 'object', required: ['nr', 'pl', 'en'], properties: { nr: { type: 'string', enum: l.map((x) => x.nr) }, pl: { type: 'string' }, en: { type: 'string' } } } } } });
/**
 * Prośba → scenopis, który przechodzi zasady gry. `pisz({prompt, ksztalt})` woła model. Najpierw całość, potem naprawa samych zepsutych linii,
 * a dopiero gdy zepsuta jest budowa (liczba scen, ten sam tytuł), całość od nowa. @returns {{scenopis, bledy, wolan, dziennik}}
 */
export async function napiszOdcinek({ plan, bledy, kraina, krok = null, temat = null, poprzednie = [], rola, serial = null, id, nr, autor, pisz, prob = 7 }) {
    const prosba = promptOdcinka({ plan, kraina, temat, poprzednie, rola, serial }), ksztalt = ksztaltOdcinka(plan, kraina, krok), dziennik = []; let s = null, zle = ['nic jeszcze nie ma'], wolan = 0, naprawy = 0;
    const sprawdz = (x) => { const b = bledy(x); if (poprzednie.some((o) => slug(o.tytul.pl) === slug(x.tytul.pl))) b.push(`tytuł: „${x.tytul.pl}” już jest, wymyśl zupełnie inny`); return b; };
    while (wolan < prob) {
        const z = s && zepsuteLinie(s, zle);
        if (!s || z.reszta || !z.linie.length || naprawy >= 3) {
            naprawy = 0; const j = wylowJson(await pisz({ ksztalt, prompt: s || wolan ? `${prosba}\n\nPoprzednia wersja odpadła:\n- ${zle.slice(0, 8).join('\n- ')}\nNapisz całość od nowa.` : prosba })); wolan++; if (!j) { zle = ['to nie był poprawny JSON']; dziennik.push(zle); s = null; continue; } s = zloz(j, { id, nr, kraina, autor, plan, krok });
        } else {
            naprawy++; const n = structuredClone(s), p = wylowJson(await pisz({ ksztalt: ksztaltNaprawy(z.linie), prompt: promptNaprawy(z.linie, plan) }))?.poprawki; wolan++;
            for (const x of Array.isArray(p) ? p : []) { const c = z.linie.find((y) => y.nr === String(x?.nr)), pl = napis(x?.pl), en = napis(x?.en); if (!c || !pl || !en) continue; const o = c.nr === 'tytul' ? n.tytul : c.nr === 'opis' ? n.opis : linie(n).find((y) => String(y.nr) === c.nr).o; Object.assign(o, { pl, en }); }
            if (sprawdz(n).length <= zle.length) s = n;
        }
        zle = sprawdz(s); dziennik.push(zle); if (!zle.length) return { scenopis: s, bledy: [], wolan, dziennik };
    }
    return { scenopis: null, bledy: zle, wolan, dziennik };
}
