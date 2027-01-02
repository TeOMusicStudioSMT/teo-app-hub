/**
 * 🎰 MASZYNA WZORÓW (Suweren 2027-01-02: „wkładasz ten bilet, pociągasz wajchę i obserwujesz, co jest z tego realizowane”).
 *
 * Bilet = odcisk wygranej partii (twór z `TworyStada` albo zapis partii z pliku, który most odtwarza sam). Apka
 * `_OtakOs_Apki/maszyna-wzorow` czyta tarczę jak walec pozytywki i gra z niej muzykę, bez modelu. Most dokłada to, co wypada do szuflady:
 *   ISKRA  pomysł. Co to ma być, z czego wyrasta i jaki jest haczyk, losuje KOD ze skrótu biletu; model pisze tytuł, pomysł i pierwszy krok.
 *   PLAN   trzy małe kroki na dziś. Dwa tematy losuje kod, model je układa, a trzeci to zawsze Złota Pauza, liczona ze spokoju partii.
 * Ten sam bilet losuje to samo, a gotowy wydruk wraca z dysku bez pytania modelu; `nowy` pisze go jeszcze raz. Iskrę można położyć na
 * Stół, skąd bierze ją Projekt Stada. Melodię zapisuje istniejąca trasa `/api/jam/nagranie`, więc Joanna może ją zaaranżować.
 */
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';

const blad = (status, message) => Object.assign(new Error(message), { status });
export const CO = ['iskra', 'plan'], JEZYKI = { pl: 'po polsku', en: 'po angielsku' }, PAMIEC = 300;
const DZIELA = ['krótki film bez ani jednego słowa', 'mała gra na pięć minut', 'piosenka', 'obraz do powieszenia na ścianie', 'zabawka z papieru albo drewna', 'książeczka na trzy strony', 'słuchowisko na jeden głos', 'taniec dla jednego stworka', 'krótka bajka do opowiedzenia na głos', 'pocztówka z miejsca, którego nie ma'];
const HACZYKI = ['wszystko dzieje się od końca', 'nikt nie może się spieszyć', 'najważniejsza rzecz jest za mała, żeby ją zauważyć', 'bohaterem jest dźwięk', 'da się to zrobić tylko we dwoje', 'po wszystkim zostaje mniej, niż było', 'każda pomyłka coś dodaje', 'wszystko wisi w powietrzu'];
const TEMATY = ['coś, co leży odłożone od tygodni', 'krótki ruch na świeżym powietrzu', 'dobre słowo dla kogoś bliskiego', 'coś zrobione rękami, bez ekranu', 'jeden kąt, który prosi się o porządek', 'piosenka wysłuchana od początku do końca', 'coś dobrego do zjedzenia', 'mały szkic pomysłu na kartce'];
const PULAPKI = { sprezyna: 'sprężyna', magnes: 'magnes', katapulta: 'katapulta', zapadnia: 'zapadnia' };
const PRZYGODY = { samowystrzal: 'ktoś wystrzelił sam siebie', przejechany: 'ktoś został przebiegnięty', sklejony: 'ktoś przykleił się do magnesu', oberwal: 'z nieba spadła skrzynia', wpadl: 'ktoś wpadł we własną dziurę', stracony: 'ktoś dostał od góry i się przewrócił' };

/** Co maszyna losuje z biletu. Czysta funkcja: ten sam skrót = te same losy. */
export function losy(o) {
    const n = (i) => parseInt(o.skrot.slice(i * 2, i * 2 + 2), 16), c = o.cechy, przygody = Object.keys(PRZYGODY).filter((k) => c.wpadki[k]), a = n(12) % TEMATY.length;
    return { dzielo: DZIELA[n(10) % DZIELA.length], haczyk: HACZYKI[n(11) % HACZYKI.length], rzecz: PULAPKI[c.skrzynka[n(13) % c.skrzynka.length]], przygoda: przygody.length ? PRZYGODY[przygody[n(14) % przygody.length]] : 'wszystko poszło gładko',
        tematy: [TEMATY[a], TEMATY[(a + 1 + (n(15) % (TEMATY.length - 1))) % TEMATY.length]], pauza: 3 + Math.round(c.spokoj / 100 * 4) + (n(16) % 4) };
}
const s = { type: 'string' }, obiekt = (p) => ({ type: 'object', properties: p, required: Object.keys(p) });
export const KSZTALT = { iskra: obiekt({ tytul: s, co_to_jest: s, co_sie_dzieje: s, pierwszy_krok: s }), plan: obiekt({ tytul: s, krok_a: s, krok_b: s }) };
/** Przykład w języku wydruku: mały model naśladuje go bardziej niż polecenie. O maszynie ani słowa, bo inaczej pisze o biletach i wajchach. */
const PRZYKLAD = {
    iskra: { pl: '{"tytul": "But pod parasolem", "co_to_jest": "Piosenka o parasolu, który co noc szuka zgubionego buta.", "co_sie_dzieje": "Śpiewa się ją szeptem, żeby but się nie spłoszył, a w ostatniej zwrotce wszyscy milkną, bo słychać kroki.", "pierwszy_krok": "Wyszepcz do telefonu pierwszą linijkę i wystukaj rytm butem o podłogę."}', en: '{"tytul": "The Shoe Under the Umbrella", "co_to_jest": "A song about an umbrella that looks for a lost shoe every night.", "co_sie_dzieje": "You whisper it so the shoe is not scared away, and in the last verse everyone goes quiet because footsteps can be heard.", "pierwszy_krok": "Whisper the first line into your phone and tap the rhythm with your shoe."}' },
    plan: { pl: '{"tytul": "Zielone i znajome", "krok_a": "Podlej kwiatek, który stoi najdalej od okna, i obróć go do światła.", "krok_b": "Zadzwoń do dawnego znajomego i zapytaj o jedną dobrą rzecz z tego tygodnia."}', en: '{"tytul": "Green and Familiar", "krok_a": "Water the plant that stands farthest from the window and turn it towards the light.", "krok_b": "Call an old friend and ask about one good thing from this week."}' },
};
export function prosba(co, l, jezyk) {
    const J = JEZYKI[jezyk], P = PRZYKLAD[co][jezyk];
    return co === 'iskra' ? `Wymyśl jeden pomysł na małe dzieło. Ma być: ${l.dzielo}.

Składniki, użyj wszystkich trzech:
- główna rzecz: ${l.rzecz}
- zdarzenie: ${l.przygoda}
- zasada: ${l.haczyk}

Przykład dla innych składników (piosenka; parasol; ktoś zgubił but; śpiewa się szeptem):
${P}

Oddaj SAM JSON z tymi samymi czterema polami, napisany ${J}:
- "tytul": dwa do pięciu słów
- "co_to_jest": jedno zdanie, zacznij od nazwania dzieła (${l.dzielo}) i powiedz, o czym jest
- "co_sie_dzieje": jedno zdanie, w którym widać zdarzenie i zasadę
- "pierwszy_krok": jedno zdanie: co zrobić najpierw, w kwadrans, tym, co jest w domu
Proste, sensowne zdania. Bez cyfr, marek i znanych postaci.` : `Ułóż dwa małe, przyjemne zadania na dziś.

- krok_a dotyczy: ${l.tematy[0]}
- krok_b dotyczy: ${l.tematy[1]}

Przykład dla innych tematów (kwiaty; dawny znajomy):
${P}

Oddaj SAM JSON z tymi samymi trzema polami, napisany ${J}:
- "tytul": dwa do pięciu słów, łączy oba zadania, z uśmiechem
- "krok_a", "krok_b": po jednym zdaniu w trybie rozkazującym: co dokładnie zrobić, najwyżej kwadrans roboty
Zadania bezpieczne, tanie, w domu albo tuż obok. Bez cyfr, marek i rad zdrowotnych.`;
}
/** Słowa, po których widać, że tekst jest po polsku (model lubi zostać przy języku prośby). */
const POLSKIE = /[ąćęłńóśźż]|\b(jest|nie|się|oraz|które|gdy|na)\b/i;
/** Odpowiedź modelu → treść wydruku albo lista błędów dla modelu. */
export function zloz(co, j, { jezyk = 'pl' } = {}) {
    if (!j || typeof j !== 'object') return { bledy: ['to nie był obiekt JSON'] }; const t = (v) => String(v ?? '').replace(/[<>*_#`]/g, '').replace(/\s+/g, ' ').trim(), b = [], w = {};
    for (const [k, od, doo] of co === 'iskra' ? [['tytul', 4, 60], ['co_to_jest', 25, 220], ['co_sie_dzieje', 25, 260], ['pierwszy_krok', 15, 220]] : [['tytul', 4, 60], ['krok_a', 15, 200], ['krok_b', 15, 200]]) { w[k] = t(j[k]); if (w[k].length < od || w[k].length > doo) b.push(`${k} ma mieć od ${od} do ${doo} znaków (jest ${w[k].length})`); }
    const razem = Object.values(w).join(' '); if (/\d/.test(razem)) b.push('bez cyfr'); if (jezyk === 'en' && POLSKIE.test(razem)) b.push('wszystkie pola mają być po angielsku'); if (/parasol|umbrella|naj?dalej od okna|farthest from the window/i.test(razem)) b.push('to przykład, a nie Twój pomysł: napisz własny');
    if (b.length) return { bledy: b }; if (co === 'plan') return { tresc: w }; const { co_to_jest: a, co_sie_dzieje: c, ...r } = w; return { tresc: { ...r, pomysl: `${a} ${c}` } };
}
const wylowJson = (x) => { const u = String(x ?? '').replace(/<think>[\s\S]*?<\/think>/gi, ''), a = u.indexOf('{'), b = u.lastIndexOf('}'); if (a < 0 || b <= a) return null; try { return JSON.parse(u.slice(a, b + 1)); } catch { return null; } };

/** @param cfg {katalog, twory (TworyStada), odciski (OdciskPartii), pisz({system, prompt, ksztalt}) → tekst, naStol({tytul, tresc}), teraz?} */
export function utworzMaszyne(cfg) {
    const PLIK = path.join(cfg.katalog, 'wydruki.json'), teraz = cfg.teraz ?? Date.now; let kolejka = Promise.resolve(); const poKolei = (f) => { const p = kolejka.then(f, f); kolejka = p.catch(() => {}); return p; };
    const wczytaj = async () => { try { const d = JSON.parse(await fs.readFile(PLIK, 'utf8')); return Array.isArray(d) ? d : []; } catch (e) { if (e.code === 'ENOENT') return []; throw blad(500, 'Plik wydruków maszyny jest nieczytelny.'); } };
    const zapisz = async (l) => { await fs.mkdir(cfg.katalog, { recursive: true }); const t = `${PLIK}.${process.pid}.tmp`; await fs.writeFile(t, JSON.stringify(l, null, 1)); await fs.rename(t, PLIK); };
    async function bilet({ twor, gra, zapis } = {}) {
        if (twor) { const p = (await cfg.twory.propozycje()).find((x) => x.id === twor); if (!p) throw blad(404, 'Nie ma takiego biletu.'); return { twor: p.id, nazwa: p.opis?.nazwa ?? null, odcisk: p.odcisk, wzor: await fs.readFile((await cfg.twory.pliki(p.id)).wzor, 'utf8'), obraz: !!p.obraz }; }
        const { odcisk, wzor } = await cfg.odciski.sprawdz({ gra: gra ?? 'zlota-pauza', zapis, wzor: true }); return { twor: null, nazwa: null, odcisk, wzor, obraz: false };
    }
    const wydruk = (x = {}) => poKolei(async () => {
        const { co, jezyk = 'pl', nowy = false } = x; if (!CO.includes(co)) throw blad(400, 'Maszyna drukuje iskrę albo plan.'); if (!Object.hasOwn(JEZYKI, jezyk)) throw blad(400, 'Nieznany język.');
        const { odcisk, twor } = await bilet(x), l = await wczytaj(), jest = l.find((w) => w.skrot === odcisk.skrot && w.co === co && w.jezyk === jezyk); if (jest && !nowy) return { wydruk: jest, zPamieci: true };
        const los = losy(odcisk), p = prosba(co, los, jezyk), system = 'Wymyślasz małe rzeczy, które da się zrobić jeszcze dziś. Piszesz prosto, konkretnie i z uśmiechem. Odpowiadasz samym JSON-em.'; let bledy = [], tresc = null;
        for (let i = 0; i < 2 && !tresc; i++) { const w = zloz(co, wylowJson(await cfg.pisz({ system, ksztalt: KSZTALT[co], prompt: bledy.length ? `${p}\n\nPOPRZEDNIA ODPOWIEDŹ MIAŁA BŁĘDY: ${bledy.join('; ')}. Popraw je i oddaj cały JSON.` : p })), { jezyk }); if (w.tresc) tresc = w.tresc; else bledy = w.bledy; }
        if (!tresc) throw blad(502, `Maszyna się zacięła: model dwa razy oddał zły wydruk (${bledy.join('; ')}).`);
        const w = { id: `w-${crypto.randomBytes(4).toString('hex')}`, skrot: odcisk.skrot, kod: odcisk.kod, twor, co, jezyk, tresc, ...(co === 'plan' ? { pauza: los.pauza } : {}), kiedy: new Date(teraz()).toISOString(), stol: null };
        await zapisz([w, ...l.filter((y) => y !== jest)].slice(0, PAMIEC)); return { wydruk: w, zPamieci: false };
    });
    /** Iskra → karta Stołu. Stado zaczyna pracę dopiero, gdy Suweren ją tam przyjmie. */
    const naStol = (id) => poKolei(async () => {
        const l = await wczytaj(), w = l.find((x) => x.id === id); if (!w) throw blad(404, 'Nie ma takiego wydruku.'); if (w.co !== 'iskra') throw blad(400, 'Na Stół idą tylko iskry.'); if (w.stol) return { wydruk: w };
        const k = await cfg.naStol({ tytul: w.tresc.tytul, tresc: `${w.tresc.tytul}\n\n${w.tresc.pomysl}\n\nPierwszy krok: ${w.tresc.pierwszy_krok}\n\nIskra z Maszyny Wzorów, bilet ${w.kod}.` }); w.stol = k.id; await zapisz(l); return { wydruk: w };
    });
    return { bilet, wydruk, naStol, async bilety() { return (await cfg.twory.propozycje()).filter((p) => p.stan !== 'odrzucony').map((p) => ({ twor: p.id, kod: p.odcisk.kod, nazwa: p.opis?.nazwa ?? null, stan: p.stan, kiedy: p.utworzono })); } };
}
/** Trasy (Straż `/api/maszyna-wzorow`: maszyna). */
export function zamontujTrasyMaszyny(app, M) {
    const odp = (f) => async (req, res) => { if (req.lokalny === false) return res.status(403).json({ success: false, message: 'Maszyna Wzorów działa tylko przy Katedrze.' }); try { res.json({ success: true, ...await f(req) }); } catch (e) { res.status(e.status ?? 500).json({ success: false, message: e.message }); } };
    app.get('/api/maszyna-wzorow/bilety', odp(async () => ({ bilety: await M.bilety() }))); app.post('/api/maszyna-wzorow/bilet', odp(async (req) => ({ bilet: await M.bilet(req.body ?? {}) })));
    app.post('/api/maszyna-wzorow/wydruk', odp((req) => M.wydruk(req.body ?? {}))); app.post('/api/maszyna-wzorow/wydruk/:id/na-stol', odp((req) => M.naStol(req.params.id)));
}
