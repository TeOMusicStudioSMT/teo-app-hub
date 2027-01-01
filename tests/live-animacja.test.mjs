// 🎥✨ Live + Animacja: prawdziwy ffmpeg (obrót, nierówne klatki, dźwięk, przezroczystość), trasy po HTTP, Straż.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import express from 'express';
import ffmpeg from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
import { argumentyWejscia, bezpiecznaNazwa, opisNagrania, policzPng, utworzLiveAnimacje, wymiary, zamontujTrasyLive } from '../services/LiveAnimacja.js';
import { SCIEZKI_TYLKO_LOKALNE } from '../services/StrazMostu.js';
const ff = (...a) => execFileSync(ffmpeg, ['-loglevel', 'error', '-y', ...a], { maxBuffer: 1 << 28 });
const piksel = (film, t, x, y) => [...ff('-ss', String(t), '-i', film, '-frames:v', '1', '-vf', `crop=2:2:${x}:${y},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-').subarray(0, 3)];

test('wymiary, nazwy i opis nagrania z telefonu', () => {
    assert.deepEqual(wymiary(3840, 2160), { szer: 1920, wys: 1080 }); assert.deepEqual(wymiary(1080, 1921), { szer: 1080, wys: 1920 }); assert.deepEqual(wymiary(640, 360), { szer: 640, wys: 360 });
    assert.equal(bezpiecznaNazwa('Mój stół: żółty! (1).MOV'), 'moj-stol-zolty-1'); assert.equal(bezpiecznaNazwa('🎥'), 'nagranie');
    const o = opisNagrania({ format: { duration: '4.5' }, streams: [{ codec_type: 'audio' }, { codec_type: 'video', width: 1920, height: 1080, color_transfer: 'arib-std-b67', side_data_list: [{ rotation: -90 }] }] });
    assert.deepEqual([o.szer, o.wys, o.hdr, o.dzwiek, o.sekundy], [1080, 1920, true, true, 4.5]); assert.throws(() => opisNagrania({ streams: [{ codec_type: 'audio' }] }), /nie ma obrazu/);
    assert.match(argumentyWejscia('a', 'b', o, { zscale: true }).join(' '), /tonemap/); assert.doesNotMatch(argumentyWejscia('a', 'b', o).join(' '), /tonemap/);
    assert.ok(SCIEZKI_TYLKO_LOKALNE.includes('/api/live-animacja')); assert.throws(() => policzPng(Buffer.from('to nie jest png')), /uszkodzona/);
});

test('droga filmu: nagranie pionowe bokiem → 30 kl./s → klatki PNG → film z dźwiękiem w montażu', async (t) => {
    const kat = fs.mkdtempSync(path.join(os.tmpdir(), 'live-')); t.after(() => fs.rmSync(kat, { recursive: true, force: true }));
    // telefon: obraz leży na boku (metadane obrotu), 24 kl./s, lewa połowa po obrocie niebieska
    ff('-f', 'lavfi', '-i', 'color=0x2040c0:s=320x180:r=24:d=1.5', '-f', 'lavfi', '-i', 'sine=440:d=1.5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', path.join(kat, 'a.mp4')); ff('-display_rotation', '90', '-i', path.join(kat, 'a.mp4'), '-c', 'copy', path.join(kat, 'tel.mov'));
    const Live = utworzLiveAnimacje({ katalog: path.join(kat, 'live'), produkcje: path.join(kat, 'produkcje'), ffmpeg, ffprobe: ffprobeStatic.path }), app = express(); app.use(express.json()); zamontujTrasyLive(app, Live, { raw: express.raw }); const srv = app.listen(0); t.after(() => srv.close());
    const B = `http://127.0.0.1:${srv.address().port}/api/live-animacja`, j = async (u, o) => { const r = await fetch(B + u, o); return { ...(await r.json()), kod: r.status }; };
    const w = await j('?nazwa=M%C3%B3j%20st%C3%B3%C5%82.mov', { method: 'POST', headers: { 'Content-Type': 'video/quicktime' }, body: fs.readFileSync(path.join(kat, 'tel.mov')) }); assert.equal(w.kod, 200); const id = w.nagranie.id; let d; for (let i = 0; i < 300; i++) { d = (await j(`/${id}`)).nagranie; if (d.stan !== 'przygotowuje') break; await new Promise((ok) => setTimeout(ok, 50)); }
    assert.equal(d.stan, 'gotowe', d.powod); assert.deepEqual([d.szer, d.wys, d.fps, d.dzwiek], [180, 320, 30, true]); assert.ok(Math.abs(d.klatek - 45) <= 1, `${d.klatek}`); assert.ok(!fs.existsSync(path.join(kat, 'live', id, 'surowe.bin')));
    assert.equal((await j(`/${id}/plan`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan: { elementy: [] } }) })).kod, 200); assert.equal((await j(`/${id}/plan`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' })).kod, 400);
    // warstwa: pół przezroczysta czerwień tylko na górze; dół zostaje z nagrania
    const png = ff('-f', 'lavfi', '-i', 'color=red@0.5:s=180x160,format=rgba,pad=180:320:0:0:black@0', '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'); assert.equal(policzPng(Buffer.concat([png, png])), 2);
    assert.equal((await j(`/${id}/klatki?nr=0`, { method: 'POST', body: png })).kod, 409); const s = await j(`/${id}/skladaj`, { method: 'POST' }); assert.equal(s.klatek, d.klatek); assert.equal((await j(`/${id}/skladaj`, { method: 'POST' })).kod, 409);
    const wyslij = (nr, b) => j(`/${id}/klatki?nr=${nr}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: b }); assert.equal((await wyslij(5, png)).kod, 409); assert.equal((await wyslij(0, png.subarray(0, 90))).kod, 400);
    for (let n = 0; n < s.klatek;) { const ile = Math.min(8, s.klatek - n); n = (await wyslij(n, Buffer.concat(Array(ile).fill(png)))).nr; if (n === 8) assert.equal((await j(`/${id}/koniec`, { method: 'POST' })).kod, 409); }
    const k = await j(`/${id}/koniec`, { method: 'POST' }); assert.equal(k.kod, 200, k.error); assert.match(k.film, /^live_moj-stol_[0-9a-f]{8}\.mp4$/); const film = path.join(kat, 'produkcje', 'live-animacja', 'montaz', k.film);
    const o = opisNagrania(JSON.parse(execFileSync(ffprobeStatic.path, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', film]))); assert.deepEqual([o.szer, o.wys, o.dzwiek], [180, 320, true]); assert.ok(Math.abs(o.sekundy - 1.5) < 0.1);
    const [r, , b] = piksel(film, 0.7, 90, 40), dol = piksel(film, 0.7, 90, 280); assert.ok(Math.abs(r - 143) < 14 && Math.abs(b - 96) < 14, `góra ${r},${b}`); assert.ok(Math.abs(dol[0] - 32) < 10 && Math.abs(dol[2] - 192) < 12, `dół ${dol}`);
    // drugi film obok pierwszego, przerwanie zwalnia kolejkę, kosz zamiast nicości
    await j(`/${id}/skladaj`, { method: 'POST' }); await wyslij(0, png); assert.equal((await j('')).sklada.nr, 1); assert.equal((await j(`/${id}`, { method: 'DELETE' })).kod, 409); assert.equal((await j(`/${id}/przerwij`, { method: 'POST' })).kod, 200); assert.equal((await j('')).sklada, null); assert.equal((await fetch(`${B}/${id}/plik/${k.film}`)).status, 200); assert.equal((await fetch(`${B}/${id}/plik/live.json`)).status, 404);
    assert.equal((await j(`/${id}`, { method: 'DELETE' })).kod, 200); assert.equal((await j('')).nagrania.length, 0); assert.equal(fs.readdirSync(path.join(kat, 'live', '_kosz')).length, 1); assert.ok(fs.existsSync(film)); assert.equal((await j('/l-zly')).kod, 404);
});
test('plik, który nie jest filmem, kończy się powodem', async (t) => { const kat = fs.mkdtempSync(path.join(os.tmpdir(), 'live-')); t.after(() => fs.rmSync(kat, { recursive: true, force: true })); const Live = utworzLiveAnimacje({ katalog: kat, produkcje: kat, ffmpeg, ffprobe: ffprobeStatic.path }), { koniec } = await Live.wgraj({ bufor: Buffer.alloc(5000, 7), nazwa: 'x' }), d = await koniec; assert.equal(d.stan, 'blad'); assert.match(d.powod, /Nie udało się/); });
