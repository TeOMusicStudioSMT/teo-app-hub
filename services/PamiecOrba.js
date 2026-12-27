/**
 * 🔮🧠 PamiecOrba — ORB przestaje zaczynać każdą rozmowę od zera.
 *
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║ CO TU JEST, A CZEGO NIE MA:                                              ║
 * ║                                                                          ║
 * ║ JEST: krótka historia ostatnich wymian (pytanie → odpowiedź) i osobna    ║
 * ║ lista USTALEŃ — zdań, które Suweren albo ORB uznał za warte zapamiętania.║
 * ║ Jedno i drugie leży w zwykłym JSON-ie na dysku Katedry i wraca do        ║
 * ║ promptu przy pierwszym pytaniu po starcie karty.                         ║
 * ║                                                                          ║
 * ║ NIE MA: wektorów, embeddingów ani „prawdziwej pamięci semantycznej".     ║
 * ║ To by było kłamstwo przez rozmach — ORB w podcaście odpowiada 2–4        ║
 * ║ zdaniami, a kontekst, który realnie zmienia odpowiedź, to kilkanaście    ║
 * ║ ostatnich zdań i garść faktów. Gdy to przestanie wystarczać, wtedy       ║
 * ║ dołożymy wyszukiwanie — nie wcześniej.                                   ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 *
 * Pamięć jest JAWNA: Suweren widzi w Hubie, ile wpisów ORB nosi, i może je
 * skasować jednym przyciskiem. Nic nie wychodzi poza maszynę.
 */

import fs from 'node:fs';
import path from 'node:path';

/** Tyle ostatnich wymian trzymamy. Więcej nie zmieści się rozsądnie w prompcie. */
export const MAX_WYMIAN = 40;
/** Ustalenia są trwalsze niż rozmowa, ale też nie rosną bez końca. */
export const MAX_FAKTOW = 60;
/** Ile wymian wchodzi do promptu (reszta leży na dysku jako historia). */
export const WYMIAN_W_KONTEKSCIE = 6;

const PUSTA = () => ({ fakty: [], wymiany: [] });

const tnij = (s, n) => String(s ?? '').trim().slice(0, n);

export function utworzPamiecOrba({ plik } = {}) {
    const sciezka = plik || path.join(process.cwd(), '_OtakOs_Wymiar', 'orb', 'pamiec.json');
    let kolejka = Promise.resolve();   // zapisy po kolei — dwa naraz gubiły wpisy

    function wczytaj() {
        try {
            const surowe = JSON.parse(fs.readFileSync(sciezka, 'utf8'));
            return {
                fakty: Array.isArray(surowe?.fakty) ? surowe.fakty : [],
                wymiany: Array.isArray(surowe?.wymiany) ? surowe.wymiany : [],
            };
        } catch {
            return PUSTA();   // brak pliku albo śmieci = pusta pamięć, nie wywrotka
        }
    }

    function zapisz(dane) {
        fs.mkdirSync(path.dirname(sciezka), { recursive: true });
        // Plik tymczasowy + podmiana: przerwany zapis nie zostawia obciętego JSON-a.
        const tmp = `${sciezka}.nowy`;
        fs.writeFileSync(tmp, JSON.stringify(dane, null, 2), 'utf8');
        fs.renameSync(tmp, sciezka);
    }

    const wKolejce = (robota) => {
        const wynik = kolejka.then(robota, robota);
        kolejka = wynik.then(() => {}, () => {});
        return wynik;
    };

    /** Co widzi Hub i telefon: liczby + treść do przejrzenia. */
    function stan() {
        const d = wczytaj();
        return {
            wymian: d.wymiany.length,
            faktow: d.fakty.length,
            fakty: d.fakty,
            ostatnie: d.wymiany.slice(-WYMIAN_W_KONTEKSCIE),
            plik: sciezka,
            maxWymian: MAX_WYMIAN,
            maxFaktow: MAX_FAKTOW,
        };
    }

    /**
     * Blok do systemowego promptu. Pusty napis, gdy pamięć pusta — wtedy ORB
     * dostaje dokładnie to, co dostawał dotąd, bez sztucznego nagłówka.
     */
    function kontekst(ileWymian = WYMIAN_W_KONTEKSCIE) {
        const d = wczytaj();
        const czesci = [];
        if (d.fakty.length) {
            czesci.push('USTALENIA, O KTÓRYCH PAMIĘTASZ:\n' + d.fakty.map((f) => `- ${f.tekst}`).join('\n'));
        }
        const ostatnie = d.wymiany.slice(-Math.max(0, ileWymian));
        if (ostatnie.length) {
            czesci.push(
                'WCZEŚNIEJ W TEJ ROZMOWIE:\n' +
                ostatnie.map((w) => `Pytanie: ${w.pytanie}\nTwoja odpowiedź: ${w.odpowiedz}`).join('\n'),
            );
        }
        return czesci.join('\n\n');
    }

    /** Dopisuje wymianę. Pusta odpowiedź NIE trafia do pamięci — to nie jest rozmowa. */
    function dopisz({ pytanie, odpowiedz, mozg } = {}) {
        const p = tnij(pytanie, 500);
        const o = tnij(odpowiedz, 2000);
        if (!p || !o) return { zapisano: false, powod: 'pytanie i odpowiedź nie mogą być puste' };
        return wKolejce(() => {
            const d = wczytaj();
            d.wymiany.push({ czas: Date.now(), pytanie: p, odpowiedz: o, mozg: tnij(mozg, 20) || 'LOCAL' });
            if (d.wymiany.length > MAX_WYMIAN) d.wymiany = d.wymiany.slice(-MAX_WYMIAN);
            zapisz(d);
            return { zapisano: true, wymian: d.wymiany.length };
        });
    }

    /** Ustalenie — zdanie, które ma przeżyć dłużej niż rozmowa. */
    function dodajFakt(tekst) {
        const t = tnij(tekst, 300);
        if (!t) return { zapisano: false, powod: 'puste ustalenie' };
        return wKolejce(() => {
            const d = wczytaj();
            if (d.fakty.some((f) => f.tekst === t)) {
                return { zapisano: false, powod: 'to ustalenie już jest', faktow: d.fakty.length };
            }
            d.fakty.push({ id: `f${Date.now().toString(36)}`, tekst: t, czas: Date.now() });
            if (d.fakty.length > MAX_FAKTOW) d.fakty = d.fakty.slice(-MAX_FAKTOW);
            zapisz(d);
            return { zapisano: true, faktow: d.fakty.length };
        });
    }

    function usunFakt(id) {
        return wKolejce(() => {
            const d = wczytaj();
            const przed = d.fakty.length;
            d.fakty = d.fakty.filter((f) => f.id !== id);
            zapisz(d);
            return { usunieto: przed !== d.fakty.length, faktow: d.fakty.length };
        });
    }

    /**
     * Czyszczenie. `co` = 'wymiany' | 'fakty' | 'wszystko'.
     * Domyślnie TYLKO rozmowa — ustalenia to osobna decyzja, bo kosztowały
     * Suwerena więcej niż jedno zdanie w okienku.
     */
    function wyczysc(co = 'wymiany') {
        return wKolejce(() => {
            const d = wczytaj();
            if (co === 'wszystko' || co === 'fakty') d.fakty = [];
            if (co === 'wszystko' || co === 'wymiany') d.wymiany = [];
            zapisz(d);
            return { wymian: d.wymiany.length, faktow: d.fakty.length };
        });
    }

    return { stan, kontekst, dopisz, dodajFakt, usunFakt, wyczysc, sciezka };
}

/** Trasy mostu. Straż trzyma `/api/orb` przy maszynie — pamięć jest prywatna. */
export function zamontujTrasyPamieciOrba(app, pamiec) {
    app.get('/api/orb/pamiec', (req, res) => {
        res.json({ success: true, ...pamiec.stan() });
    });

    app.get('/api/orb/pamiec/kontekst', (req, res) => {
        res.json({ success: true, kontekst: pamiec.kontekst() });
    });

    app.post('/api/orb/pamiec/wymiana', async (req, res) => {
        const wynik = await pamiec.dopisz(req.body || {});
        res.status(wynik.zapisano ? 200 : 400).json({ success: wynik.zapisano, ...wynik });
    });

    app.post('/api/orb/pamiec/fakt', async (req, res) => {
        const wynik = await pamiec.dodajFakt(req.body?.tekst);
        res.status(wynik.zapisano ? 200 : 400).json({ success: wynik.zapisano, ...wynik });
    });

    app.delete('/api/orb/pamiec/fakt/:id', async (req, res) => {
        res.json({ success: true, ...(await pamiec.usunFakt(req.params.id)) });
    });

    app.delete('/api/orb/pamiec', async (req, res) => {
        const co = ['wymiany', 'fakty', 'wszystko'].includes(req.query?.co) ? req.query.co : 'wymiany';
        res.json({ success: true, co, ...(await pamiec.wyczysc(co)) });
    });
}

export default { utworzPamiecOrba, zamontujTrasyPamieciOrba, MAX_WYMIAN, MAX_FAKTOW, WYMIAN_W_KONTEKSCIE };
