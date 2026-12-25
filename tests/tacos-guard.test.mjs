import test from 'node:test';
import assert from 'node:assert/strict';
import { uruchomBezpiecznie } from '../core/tacos-guard.js';

test('strażnik karty: „spawn UNKNOWN” rzucony od razu trafia do callbacku, nie do mostu', () => {
    let blad = null;
    uruchomBezpiecznie('nvidia-smi', (e) => { blad = e; }, { uruchom: () => { throw new Error('spawn UNKNOWN'); } });
    assert.match(blad.message, /spawn UNKNOWN/);
});
test('strażnik karty: zwykły wynik przechodzi, a proces ma limit czasu i nie miga oknem', () => {
    let wynik = null, opcje = null;
    uruchomBezpiecznie('nvidia-smi', (_e, out) => { wynik = out; }, { uruchom: (_p, o, k) => { opcje = o; k(null, '1, x, 5 MiB'); } });
    assert.equal(wynik, '1, x, 5 MiB'); assert.equal(opcje.windowsHide, true); assert.ok(opcje.timeout > 0);
});
