/**
 * 🏗️ Generator pokojów RooM dla mostu (Budowniczy Pokojów) — OSOBNY proces, bo kod gry (.ts) czyta `location`
 * i nie powinien żyć w procesie mostu. Wejście (stdin, JSON): {tryb: 'katalog'} albo {tryb: 'zbuduj', blueprint, ziarno, id}
 *   albo {tryb: 'nakladkaEn', jezyk: 'en', blueprint, ziarno, id, pl} (pl = polski manifest → `<pokój>.en.json`).
 *   albo {tryb: 'arenaKatalog'} / {tryb: 'arenaSprawdz', paczka} (ACH SQUER C — zagadki i wróżby Stada).
 * Wyjście (stdout, JSON): katalog {motywy:[{id,nazwa}], mechaniki:[{id,nazwa}]} albo wynik zbudujZBlueprintu gry.
 * Gra: OTAKOS_SWIATY_GRA albo ../_OtakOs_Apki/swiaty-katedry obok mostu.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

let dane = '';
for await (const k of process.stdin) dane += k;
const z = JSON.parse(dane || '{}');
// język procesu = język gry (jezyk.ts czyta ?jezyk= przy imporcie, więc PRZED importem kodu gry)
globalThis.location ??= { search: z.jezyk === 'en' ? '?jezyk=en' : '', hash: '', pathname: '/', origin: 'http://127.0.0.1' };
const TU = path.dirname(fileURLToPath(import.meta.url));
const GRA = process.env.OTAKOS_SWIATY_GRA || path.resolve(TU, '..', '..', '..', '_OtakOs_Apki', 'swiaty-katedry');
const imp = (p) => import(pathToFileURL(path.join(GRA, 'src', p)).href);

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
} else if (z.tryb === 'nakladkaEn') {
    const k = await imp('towarzysz/ksiegaAI.ts');
    wynik = k.nakladkaEnZBlueprintu(z.blueprint, z.ziarno, z.id, z.pl);
} else if (z.tryb === 'arenaKatalog') {
    // 📜🔮 ACH SQUER C: cechy przedmiotu i rodzaje wróżb z KODU GRY (jedno źródło prawdy)
    const za = await imp('arena/zasady.ts'), st = await imp('arena/stado.ts');
    wynik = { cechy: za.CECHY, slowa: za.SLOWA, rodzajeWrozb: st.RODZAJE_WROZB };
} else if (z.tryb === 'arenaSprawdz') {
    // {paczka: {zagadki, wrozby}} → każdy wpis: czysty albo błędy (tym samym `sprawdzZagadke` co gra)
    const st = await imp('arena/stado.ts');
    const p = z.paczka ?? {};
    wynik = {
        zagadki: (Array.isArray(p.zagadki) ? p.zagadki : []).map((x) => st.sprawdzZagadke(x)),
        wrozby: (Array.isArray(p.wrozby) ? p.wrozby : []).map((x) => st.sprawdzWrozbe(x)),
    };
} else wynik = { ok: false, bledy: ['nieznany tryb'] };
process.stdout.write(JSON.stringify(wynik));
