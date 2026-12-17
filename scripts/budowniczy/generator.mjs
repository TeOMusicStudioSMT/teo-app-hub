/**
 * 🏗️ Generator pokojów RooM dla mostu (Budowniczy Pokojów) — OSOBNY proces, bo kod gry (.ts) czyta `location`
 * i nie powinien żyć w procesie mostu. Wejście (stdin, JSON): {tryb: 'katalog'} albo {tryb: 'zbuduj', blueprint, ziarno, id}.
 * Wyjście (stdout, JSON): katalog {motywy:[{id,nazwa}], mechaniki:[{id,nazwa}]} albo wynik zbudujZBlueprintu gry.
 * Gra: OTAKOS_SWIATY_GRA albo ../_OtakOs_Apki/swiaty-katedry obok mostu.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

globalThis.location ??= { search: '', hash: '', pathname: '/', origin: 'http://127.0.0.1' };
const TU = path.dirname(fileURLToPath(import.meta.url));
const GRA = process.env.OTAKOS_SWIATY_GRA || path.resolve(TU, '..', '..', '..', '_OtakOs_Apki', 'swiaty-katedry');
const imp = (p) => import(pathToFileURL(path.join(GRA, 'src', p)).href);

let dane = '';
for await (const k of process.stdin) dane += k;
const z = JSON.parse(dane || '{}');
let wynik;
if (z.tryb === 'katalog') {
    const g = await imp('silnik/generator.ts');
    wynik = {
        motywy: g.ID_MOTYWOW.map((id) => ({ id, nazwa: g.MOTYWY[id]?.nazwa ?? id })),
        mechaniki: g.MECHANIKI.map((id) => ({ id, nazwa: g.OPIS_MECHANIK[id]?.nazwa ?? id })),
    };
} else if (z.tryb === 'zbuduj') {
    const k = await imp('towarzysz/ksiegaAI.ts');
    wynik = k.zbudujZBlueprintu(z.blueprint, z.ziarno, z.id);
} else wynik = { ok: false, bledy: ['nieznany tryb'] };
process.stdout.write(JSON.stringify(wynik));
