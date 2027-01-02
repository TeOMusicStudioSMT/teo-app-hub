/**
 * 🖐️ ODCISK PARTII — most sprawdza, czy partia naprawdę się wydarzyła (Suweren 2027-01-02, pierwszy krok Tworu Stada,
 * `docs/designs/twor-stada-asset-grv.md`).
 *
 * Gra przysyła zapis klawiszy. Most odtwarza go TĄ SAMĄ regułą, którą liczy gra (`<gra>/src/rdzen/odcisk.ts`, nie kopia), więc cech
 * nie trzeba brać na słowo. Zapis bez wygranej albo przerobiony nie daje odcisku.
 * Każde sprawdzenie idzie w osobnym wątku: nie wstrzymuje mostu, ma limit czasu i zawsze czyta bieżące zasady gry z dysku.
 * ⚠️ UCZCIWIE: odcisk dowodzi, że partia jest prawidłowa. Nie dowodzi, że grał człowiek. Nic tu nie jest zapisywane ani nagradzane.
 */
import { Worker } from 'worker_threads';
import fs from 'fs/promises';
import path from 'path';
import { pathToFileURL } from 'url';

export const GRY = ['zlota-pauza'], LIMIT_MS = 20_000;
const blad = (status, message) => Object.assign(new Error(message), { status });
const KOD = `const { parentPort, workerData: d } = require('worker_threads');
import(d.url).then((Z) => { const o = Z.odciskPartii(d.zapis); parentPort.postMessage({ odcisk: o, zgodny: d.odcisk ? Z.tenSam(o, d.odcisk) : null, wzor: o && d.wzor ? Z.wzorOdcisku(o) : null }); }).catch((e) => parentPort.postMessage({ blad: e.message }));`;

/** @param o {katalogApek, limitMs?} */
export function utworzOdciski({ katalogApek, limitMs = LIMIT_MS }) {
    let praca = 0;
    return {
        /** Liczy odcisk z zapisu i porównuje z tym z gry, gdy go podano. */
        async sprawdz({ gra = 'zlota-pauza', zapis, odcisk = null, wzor = false } = {}) {
            if (!GRY.includes(gra)) throw blad(404, 'Ta gra nie daje jeszcze odcisku partii.'); if (!zapis || typeof zapis !== 'object') throw blad(400, 'Brak zapisu partii.');
            const plik = path.join(katalogApek, gra, 'src', 'rdzen', 'odcisk.ts'); try { await fs.access(plik); } catch { throw blad(404, `Nie widzę reguły odcisku w grze (${plik}).`); }
            if (praca >= 2) throw blad(429, 'Most sprawdza już dwie partie. Spróbuj za chwilę.'); praca++;
            try {
                const w = await new Promise((ok, zle) => {
                    const wt = new Worker(KOD, { eval: true, workerData: { url: pathToFileURL(plik).href, zapis, odcisk, wzor } }), t = setTimeout(() => { wt.terminate(); zle(blad(408, 'Odtwarzanie partii trwało za długo.')); }, limitMs);
                    const koniec = (f, x) => { clearTimeout(t); f(x); wt.terminate(); }; wt.once('message', (x) => koniec(ok, x)); wt.once('error', (e) => koniec(zle, blad(500, `Nie umiem wczytać zasad gry: ${e.message}`)));
                });
                if (w.blad) throw blad(500, `Nie umiem wczytać zasad gry: ${w.blad}`); if (!w.odcisk) throw blad(422, 'Ten zapis nie kończy się wygraną albo pochodzi z innej wersji zasad.'); return w;
            } finally { praca--; }
        },
    };
}

/** Trasa — PRZED `/api/grv/:id`. Tylko maszyna Suwerena. */
export function zamontujTrasyOdciskow(app, O) {
    app.post('/api/grv/odcisk', async (req, res) => { if (req.lokalny === false) return res.status(403).json({ success: false, message: 'Odciski partii sprawdza tylko maszyna Suwerena.' }); try { res.json({ success: true, ...await O.sprawdz(req.body ?? {}) }); } catch (e) { res.status(e.status ?? 500).json({ success: false, message: e.message }); } });
}
