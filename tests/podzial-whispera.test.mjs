import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { podzial, podzialPliku, sekundyWav16k, PROG_PODZIALU_S } from '../services/PodzialWhispera.js';

test('krótkie polecenie idzie do Whispera w całości, długie nagranie w czterech częściach', () => {
    assert.equal(sekundyWav16k(44 + 32000 * 3), 3);
    for (const s of [0, 3, 60, PROG_PODZIALU_S - 1]) assert.deepEqual(podzial(s), ['-p', '1']);
    assert.deepEqual(podzial(PROG_PODZIALU_S), ['-p', '4']);
});
test('plik: długość z rozmiaru, a brak pliku = w całości', () => {
    const k = fs.mkdtempSync(path.join(os.tmpdir(), 'whisper-')), p = path.join(k, 'a.wav');
    fs.writeFileSync(p, ''); fs.truncateSync(p, 44 + 32000 * 3); assert.deepEqual(podzialPliku(p), ['-p', '1']);
    fs.truncateSync(p, 44 + 32000 * PROG_PODZIALU_S); assert.deepEqual(podzialPliku(p), ['-p', '4']);
    assert.deepEqual(podzialPliku(path.join(k, 'nie-ma.wav')), ['-p', '1']); fs.rmSync(k, { recursive: true, force: true });
});
test('most nie ma już sztywnego podziału na cztery', () => {
    assert.ok(!fs.readFileSync(new URL('../wiesio-bridge.js', import.meta.url), 'utf8').includes("'-p', '4'"));
});
