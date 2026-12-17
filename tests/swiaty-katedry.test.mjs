// 🌍 Światy Katedry (docs/designs/swiaty-katedry.md): walidator manifestu pokoju i jego bliźniak w grze.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { oczyscManifest, LIMITY, sprawdzLancuch, naOdpowiedz } from '../services/SwiatyKatedry.js';

const GRA = path.resolve(process.cwd(), '..', '_OtakOs_Apki', 'swiaty-katedry');
const PLIK_GRY = path.join(GRA, 'src', 'silnik', 'manifest.ts');
const KARCZMA = path.join(GRA, 'public', 'swiaty', 'one-jo-puso', 'pokoje', 'karczma.json');
const jestGra = fsSync.existsSync(PLIK_GRY) && fsSync.existsSync(KARCZMA);
const SKLADNICA = process.env.OTAKOS_SKLADNICA || path.join(process.cwd(), '_OtakOs_Assety');

/** Najmniejszy poprawny pokój — z niego budujemy złe warianty. */
const maly = () => ({
    format: 'pokoj-1', id: 'proba', swiat: 'test', nazwa: 'Próba', wersja: 3,
    wymiary: { x: 10, z: 8, wys: 4 },
    wyglad: { podloga: '#112233', sciany: '#445566', tlo: '#000000' },
    start: { x: 0, z: 2 },
    swiatla: [{ id: 'sw', rodzaj: 'punkt', kolor: '#FFAA00', moc: 3, poz: [0, 3, 0], zasieg: 8 }],
    obiekty: [{ id: 'stol', ksztalt: 'stol', poz: [1, 0, 1], wysokosc: 0.8 }],
    skarby: [{ id: 'nuta', nazwa: 'Nuta', ksztalt: 'kula', poz: [-2, 0.5, -2], wysokosc: 0.3, ukryty: true }],
});
const zmien = (f) => { const m = maly(); f(m); return m; };

/** 🗝️ Pokój z łańcuchem: wskazówka → zagadka → zamknięte drzwi; klucz-skarb. */
const zagadkowy = () => zmien((m) => {
    m.obiekty = [
        { id: 'mapa', ksztalt: 'plyta', poz: [-3, 0, -3.5], wysokosc: 1, akcja: { rodzaj: 'wskazowka', tytul: 'Mapa', tekst: 'Trzy latarnie.', obraz: 'obrazy/mapa.png', daje: 'slad-mapy' } },
        { id: 'kufer', ksztalt: 'skrzynia', poz: [3, 0, -3], wysokosc: 0.6, akcja: { rodzaj: 'zagadka', pytanie: 'Ile latarni?', odpowiedzi: ['Trzy', '3'], podpowiedz: 'Mapa.', po: 'Klik.', wymaga: ['slad-mapy'], zamkniete: 'Najpierw mapa.', daje: 'klucz' } },
        { id: 'drzwi', ksztalt: 'plyta', poz: [0, 0, -3.9], wysokosc: 2, akcja: { rodzaj: 'przejscie', pokoj: 'proba', wymaga: ['klucz', 'moneta'], zamkniete: 'Zamknięte.' } },
    ];
    m.skarby[0].daje = 'moneta';
});

const ZLE = {
    'nie obiekt': [null, 'manifest'],
    'lista zamiast obiektu': [[], 'manifest'],
    'zły format': [zmien((m) => { m.format = 'pokoj-2'; }), 'format'],
    'nieznane pole na wierzchu': [zmien((m) => { m.skrypt = 'alert(1)'; }), 'nieznane pole „skrypt”'],
    'nieznane pole w obiekcie': [zmien((m) => { m.obiekty[0].kod = 1; }), 'obiekty[0]: nieznane pole „kod”'],
    'pokój za duży': [zmien((m) => { m.wymiary.x = 61; }), 'wymiary.x'],
    'obiekt poza pokojem': [zmien((m) => { m.obiekty[0].poz = [5.5, 0, 0]; }), 'obiekty[0].poz: poza pokojem'],
    'obiekt pod podłogą': [zmien((m) => { m.obiekty[0].poz = [0, -1, 0]; }), 'wysokość y'],
    'start poza pokojem': [zmien((m) => { m.start.z = 4.5; }), 'start: poza pokojem'],
    'bryła i kształt naraz': [zmien((m) => { m.obiekty[0].bryla = 'skladnica:bryly/a/b.glb'; }), 'dokładnie jedno'],
    'ani bryły, ani kształtu': [zmien((m) => { delete m.obiekty[0].ksztalt; }), 'dokładnie jedno'],
    'bryła spoza Składnicy': [zmien((m) => { delete m.obiekty[0].ksztalt; m.obiekty[0].bryla = 'https://zly.pl/x.glb'; }), 'obiekty[0].bryla'],
    'bryła z wyjściem w górę': [zmien((m) => { delete m.obiekty[0].ksztalt; m.obiekty[0].bryla = 'skladnica:bryly/a/../../x.glb'; }), 'obiekty[0].bryla'],
    'nieznany kształt': [zmien((m) => { m.obiekty[0].ksztalt = 'smok'; }), 'obiekty[0].ksztalt'],
    'zły kolor': [zmien((m) => { m.wyglad.podloga = 'red'; }), 'wyglad.podloga'],
    'pozycja dla otoczenia': [zmien((m) => { m.swiatla[0] = { id: 'o', rodzaj: 'otoczenie', kolor: '#ffffff', moc: 1, poz: [0, 1, 0] }; }), 'nie ma pozycji'],
    'zasięg dla kierunkowego': [zmien((m) => { m.swiatla[0].rodzaj = 'kierunkowe'; }), 'zasięg ma tylko'],
    'światło za mocne': [zmien((m) => { m.swiatla[0].moc = 99; }), 'swiatla[0].moc'],
    'powtórzone id obiektu i skarbu': [zmien((m) => { m.skarby[0].id = 'stol'; }), 'id „stol” powtórzone'],
    'skarb bez nazwy': [zmien((m) => { m.skarby[0].nazwa = '  '; }), 'skarb musi mieć nazwę'],
    'liczba jako tekst': [zmien((m) => { m.obiekty[0].wysokosc = '0.8'; }), 'ma być liczbą'],
    'nieskończoność': [zmien((m) => { m.obiekty[0].obrot = Infinity; }), 'ma być liczbą'],
    'wersja ułamkowa': [zmien((m) => { m.wersja = 1.5; }), 'wersja'],
    'zła akcja': [zmien((m) => { m.obiekty[0].akcja = { rodzaj: 'skrypt', kod: 'x' }; }), 'akcja.rodzaj'],
    'pole obce w akcji': [zmien((m) => { m.obiekty[0].akcja = { rodzaj: 'opis', tekst: 'a', dialog: 'b' }; }), 'nieznane pole „dialog”'],
    'muzyka z wyjściem w górę': [zmien((m) => { m.muzyka = { plik: 'muzyka:../../sekret.mp3' }; }), 'muzyka.plik'],
    'muzyka nie dźwiękiem': [zmien((m) => { m.muzyka = { plik: 'muzyka:a.exe' }; }), 'muzyka.plik'],
    'za dużo obiektów': [zmien((m) => { m.obiekty = Array.from({ length: LIMITY.obiektow + 1 }, (_, i) => ({ id: `o${i}`, ksztalt: 'kula', poz: [0, 0, 0], wysokosc: 0.2 })); }), `najwyżej ${LIMITY.obiektow}`],
    'bez nazwy': [zmien((m) => { m.nazwa = ''; }), 'pokój musi mieć nazwę'],
    'zagadka bez odpowiedzi': [(() => { const m = zagadkowy(); m.obiekty[1].akcja.odpowiedzi = []; return m; })(), 'co najmniej jedną odpowiedzią'],
    'zagadka z pustą odpowiedzią': [(() => { const m = zagadkowy(); m.obiekty[1].akcja.odpowiedzi = ['  ']; return m; })(), 'pusta odpowiedź'],
    'zagadka nic nie daje': [(() => { const m = zagadkowy(); delete m.obiekty[1].akcja.daje; return m; })(), 'zagadka musi coś dawać'],
    'zagadka bez pytania': [(() => { const m = zagadkowy(); m.obiekty[1].akcja.pytanie = ''; return m; })(), 'zagadka musi mieć pytanie'],
    'wskazówka bez tekstu': [(() => { const m = zagadkowy(); m.obiekty[0].akcja.tekst = ''; return m; })(), 'wskazówka musi mieć tekst'],
    'obraz spoza katalogu świata': [(() => { const m = zagadkowy(); m.obiekty[0].akcja.obraz = '../../sekret.png'; return m; })(), 'akcja.obraz'],
    'obraz z adresu': [(() => { const m = zagadkowy(); m.obiekty[0].akcja.obraz = 'https://zly.pl/a.png'; return m; })(), 'akcja.obraz'],
    'flaga ze złym id': [(() => { const m = zagadkowy(); m.obiekty[2].akcja.wymaga = ['Klucz Złoty']; return m; })(), 'wymaga[0]'],
    'flaga powtórzona': [(() => { const m = zagadkowy(); m.obiekty[2].akcja.wymaga = ['klucz', 'klucz']; return m; })(), 'flaga powtórzona'],
    'zamknięte bez wymaga': [(() => { const m = zagadkowy(); delete m.obiekty[2].akcja.wymaga; return m; })(), 'nigdy się nie pokaże'],
    'przejście nic nie daje': [(() => { const m = zagadkowy(); m.obiekty[2].akcja.daje = 'x'; return m; })(), 'nieznane pole „daje”'],
    'za dużo odpowiedzi': [(() => { const m = zagadkowy(); m.obiekty[1].akcja.odpowiedzi = ['a', 'b', 'c', 'd', 'e', 'f']; return m; })(), `najwyżej ${LIMITY.odpowiedzi}`],
    'motyw: nieznany materiał': [zmien((m) => { m.motyw = { podloga: 'marmur' }; }), 'jeden z: gladka, deski, kamien, tynk'],
    'motyw: nieznane pole': [zmien((m) => { m.motyw = { tekstura: 'x' }; }), 'nieznane pole „tekstura”'],
    'motyw: cokół wyższy niż ściana': [zmien((m) => { m.motyw = { cokol: 'kamien', cokolWys: 99 }; }), 'motyw.cokolWys: poza zakresem'],
    'motyw: wysokość cokołu bez cokołu': [zmien((m) => { m.motyw = { cokolWys: 1 }; }), 'wysokość cokołu bez „cokol”'],
    'motyw: ekspozycja poza zakresem': [zmien((m) => { m.motyw = { ekspozycja: 9 }; }), 'motyw.ekspozycja: poza zakresem'],
    'latarnia, która nie jest punktem': [zmien((m) => { m.swiatla.push({ id: 'otocz', rodzaj: 'otoczenie', kolor: '#ffffff', moc: 0.3, latarnia: true }); }), 'latarnią może być tylko światło „punkt”'],
    'śnieg poza zakresem': [zmien((m) => { m.motyw = { snieg: 1.5 }; }), 'motyw.snieg: poza zakresem 0…1'],
    'nieznany kształt zimowy': [zmien((m) => { m.obiekty[0].ksztalt = 'sopel'; }), 'obiekty[0].ksztalt'],
    'znikaPo z polską literą': [zmien((m) => { m.obiekty[0].znikaPo = 'lód'; }), 'obiekty[0].znikaPo'],
    'pokrętło zaczyna w dobrym położeniu': [zmien((m) => { m.obiekty[0].akcja = { ...{ rodzaj: 'pokretlo', pozycje: ['północ', 'wschód', 'południe', 'zachód'], start: 0, dobra: 2, daje: 'ustawiony' }, start: 2 }; }), 'obiekty[0].akcja.start'],
    'pokrętło z jednym położeniem': [zmien((m) => { m.obiekty[0].akcja = { ...{ rodzaj: 'pokretlo', pozycje: ['północ', 'wschód', 'południe', 'zachód'], start: 0, dobra: 2, daje: 'ustawiony' }, pozycje: ['tylko'], dobra: 0, start: 0 }; }), 'obiekty[0].akcja.pozycje'],
    'pokrętło bez flagi': [zmien((m) => { const a = { ...{ rodzaj: 'pokretlo', pozycje: ['północ', 'wschód', 'południe', 'zachód'], start: 0, dobra: 2, daje: 'ustawiony' } }; delete a.daje; m.obiekty[0].akcja = a; }), 'obiekty[0].akcja.daje'],
    'pokrętło: dobre położenie poza listą': [zmien((m) => { m.obiekty[0].akcja = { ...{ rodzaj: 'pokretlo', pozycje: ['północ', 'wschód', 'południe', 'zachód'], start: 0, dobra: 2, daje: 'ustawiony' }, dobra: 4 }; }), 'obiekty[0].akcja.dobra'],
    'kurs bez tarcz': [zmien((m) => { m.obiekty[0].akcja = { ...{ rodzaj: 'kurs', tarcze: [{ nazwa: 'Róża', pozycje: ['N', 'E', 'S', 'W'], dobra: 1 }, { nazwa: 'Gwiazda', pozycje: ['Polarna', 'Syriusz'], dobra: 0 }], daje: 'kurs' }, tarcze: [] }; }), 'obiekty[0].akcja.tarcze'],
    'kurs ustawiony od startu': [zmien((m) => { m.obiekty[0].akcja = { ...{ rodzaj: 'kurs', tarcze: [{ nazwa: 'Róża', pozycje: ['N', 'E', 'S', 'W'], dobra: 1 }, { nazwa: 'Gwiazda', pozycje: ['Polarna', 'Syriusz'], dobra: 0 }], daje: 'kurs' }, tarcze: [{ nazwa: 'Róża', pozycje: ['N', 'E'], dobra: 0 }] }; }), 'obiekty[0].akcja.tarcze'],
    'kurs: tarcza z nieznanym polem': [zmien((m) => { m.obiekty[0].akcja = { ...{ rodzaj: 'kurs', tarcze: [{ nazwa: 'Róża', pozycje: ['N', 'E', 'S', 'W'], dobra: 1 }, { nazwa: 'Gwiazda', pozycje: ['Polarna', 'Syriusz'], dobra: 0 }], daje: 'kurs' }, tarcze: [{ nazwa: 'Róża', pozycje: ['N', 'E'], dobra: 1, start: 0 }] }; }), 'obiekty[0].akcja.tarcze[0]: nieznane pole „start”'],
    'kurs: dobre położenie poza tarczą': [zmien((m) => { m.obiekty[0].akcja = { ...{ rodzaj: 'kurs', tarcze: [{ nazwa: 'Róża', pozycje: ['N', 'E', 'S', 'W'], dobra: 1 }, { nazwa: 'Gwiazda', pozycje: ['Polarna', 'Syriusz'], dobra: 0 }], daje: 'kurs' }, tarcze: [{ nazwa: 'Róża', pozycje: ['N', 'E'], dobra: 2 }] }; }), 'obiekty[0].akcja.tarcze[0].dobra'],
    'kurs: tarcza bez nazwy': [zmien((m) => { m.obiekty[0].akcja = { ...{ rodzaj: 'kurs', tarcze: [{ nazwa: 'Róża', pozycje: ['N', 'E', 'S', 'W'], dobra: 1 }, { nazwa: 'Gwiazda', pozycje: ['Polarna', 'Syriusz'], dobra: 0 }], daje: 'kurs' }, tarcze: [{ nazwa: '', pozycje: ['N', 'E'], dobra: 1 }] }; }), 'obiekty[0].akcja.tarcze[0].nazwa'],
    'kurs bez flagi': [zmien((m) => { const a = { ...{ rodzaj: 'kurs', tarcze: [{ nazwa: 'Róża', pozycje: ['N', 'E', 'S', 'W'], dobra: 1 }, { nazwa: 'Gwiazda', pozycje: ['Polarna', 'Syriusz'], dobra: 0 }], daje: 'kurs' } }; delete a.daje; m.obiekty[0].akcja = a; }), 'obiekty[0].akcja.daje'],
    'kurs: pięć tarcz': [zmien((m) => { const t = { nazwa: 'T', pozycje: ['a', 'b'], dobra: 1 }; m.obiekty[0].akcja = { ...{ rodzaj: 'kurs', tarcze: [{ nazwa: 'Róża', pozycje: ['N', 'E', 'S', 'W'], dobra: 1 }, { nazwa: 'Gwiazda', pozycje: ['Polarna', 'Syriusz'], dobra: 0 }], daje: 'kurs' }, tarcze: [t, t, t, t, t] }; }), 'obiekty[0].akcja.tarcze'],
    'wiązka: nieznane pole': [zmien((m) => { m.wiazki = [{ ...{ id: 'w1', od: [0, 1, 0], do: [1, 1, 1] }, daje: 'x' }]; }), 'wiazki[0]: nieznane pole „daje”'],
    'wiązka poza pokojem': [zmien((m) => { m.wiazki = [{ ...{ id: 'w1', od: [0, 1, 0], do: [1, 1, 1] }, do: [99, 1, 0] }]; }), 'wiazki[0].do'],
    'wiązka w jednym punkcie': [zmien((m) => { m.wiazki = [{ ...{ id: 'w1', od: [0, 1, 0], do: [1, 1, 1] }, do: [0, 1, 0] }]; }), 'wiazki[0]: wiązka zaczyna się i kończy'],
    'wiązka: id powtórzone': [zmien((m) => { m.wiazki = [{ id: 'w1', od: [0, 1, 0], do: [1, 1, 1] }, { id: 'w1', od: [0, 1, 0], do: [1, 1, 1] }]; }), 'wiazki: id „w1” powtórzone'],
    'wiązka: zły kolor': [zmien((m) => { m.wiazki = [{ ...{ id: 'w1', od: [0, 1, 0], do: [1, 1, 1] }, kolor: 'złoty' }]; }), 'wiazki[0].kolor'],
    'wiązki: za dużo': [zmien((m) => { m.wiazki = Array.from({ length: 13 }, (_, i) => ({ ...{ id: 'w1', od: [0, 1, 0], do: [1, 1, 1] }, id: `w${i}` })); }), 'wiazki: najwyżej 12'],
    'receptura: za mało składników': [zmien((m) => { m.obiekty.push({ id: 'kociol', ksztalt: 'kula', poz: [1, 0, 1], wysokosc: 0.8, akcja: { rodzaj: 'receptura', skladniki: ['Sól', 'Rtęć', 'Siarka'], kolejnosc: [0, 1, 2], daje: 'eliksir' } }); m.obiekty.at(-1).akcja.skladniki = ['Sól', 'Rtęć']; m.obiekty.at(-1).akcja.kolejnosc = [0, 1]; }), 'skladniki: lista od 3 do 8'],
    'receptura: składnik powtórzony': [zmien((m) => { m.obiekty.push({ id: 'kociol', ksztalt: 'kula', poz: [1, 0, 1], wysokosc: 0.8, akcja: { rodzaj: 'receptura', skladniki: ['Sól', 'Rtęć', 'Siarka'], kolejnosc: [0, 1, 2], daje: 'eliksir' } }); m.obiekty.at(-1).akcja.skladniki = ['Sól', 'Rtęć', 'sol']; }), 'składnik powtórzony'],
    'receptura: numer spoza listy': [zmien((m) => { m.obiekty.push({ id: 'kociol', ksztalt: 'kula', poz: [1, 0, 1], wysokosc: 0.8, akcja: { rodzaj: 'receptura', skladniki: ['Sól', 'Rtęć', 'Siarka'], kolejnosc: [0, 1, 2], daje: 'eliksir' } }); m.obiekty.at(-1).akcja.kolejnosc = [0, 3]; }), 'kolejnosc[1]: numer składnika od 0 do 2'],
    'receptura: za krótka kolejność': [zmien((m) => { m.obiekty.push({ id: 'kociol', ksztalt: 'kula', poz: [1, 0, 1], wysokosc: 0.8, akcja: { rodzaj: 'receptura', skladniki: ['Sól', 'Rtęć', 'Siarka'], kolejnosc: [0, 1, 2], daje: 'eliksir' } }); m.obiekty.at(-1).akcja.kolejnosc = [1]; }), 'kolejnosc: lista od 2 do 6'],
    'receptura bez daje': [zmien((m) => { m.obiekty.push({ id: 'kociol', ksztalt: 'kula', poz: [1, 0, 1], wysokosc: 0.8, akcja: { rodzaj: 'receptura', skladniki: ['Sól', 'Rtęć', 'Siarka'], kolejnosc: [0, 1, 2], daje: 'eliksir' } }); delete m.obiekty.at(-1).akcja.daje; }), 'receptura musi coś dawać'],
    'znicze: dziura w numerach': [zmien((m) => { const z = (n, k, daje) => ({ id: `kula-${n}`, ksztalt: 'kolumna', poz: [n - 2, 0, 1], wysokosc: 3, akcja: { rodzaj: 'znicz', grupa: 'kule', kolejnosc: k, ...(daje ? { daje } : {}) } }); m.obiekty.push(z(1, 1), z(2, 3, 'portal')); }), 'numery mają iść od 1 do 2'],
    'znicze: flaga nie u ostatniego': [zmien((m) => { const z = (n, k, daje) => ({ id: `kula-${n}`, ksztalt: 'kolumna', poz: [n - 2, 0, 1], wysokosc: 3, akcja: { rodzaj: 'znicz', grupa: 'kule', kolejnosc: k, ...(daje ? { daje } : {}) } }); m.obiekty.push(z(1, 1, 'x'), z(2, 2, 'portal')); }), 'flagę daje tylko ostatni'],
    'znicze: ostatni bez flagi': [zmien((m) => { const z = (n, k, daje) => ({ id: `kula-${n}`, ksztalt: 'kolumna', poz: [n - 2, 0, 1], wysokosc: 3, akcja: { rodzaj: 'znicz', grupa: 'kule', kolejnosc: k, ...(daje ? { daje } : {}) } }); m.obiekty.push(z(1, 1), z(2, 2)); }), 'ostatni znicz musi coś dawać'],
    'słowo: miejsce poza pokojem': [zmien((m) => { const o = (akcja) => ({ id: 'oltarz-slowa', ksztalt: 'plyta', poz: [0, 0, 1], wysokosc: 1, akcja: { rodzaj: 'stworz_ze_slowa', ...akcja } }); m.obiekty.push(o({ miejsce: [99, 1, 0] })); }), 'miejsce'],
    'słowo: bez miejsca': [zmien((m) => { const o = (akcja) => ({ id: 'oltarz-slowa', ksztalt: 'plyta', poz: [0, 0, 1], wysokosc: 1, akcja: { rodzaj: 'stworz_ze_slowa', ...akcja } }); m.obiekty.push(o({})); }), 'miejsce: ma być [x, y, z]'],
    'słowo: za wysoka bryła': [zmien((m) => { const o = (akcja) => ({ id: 'oltarz-slowa', ksztalt: 'plyta', poz: [0, 0, 1], wysokosc: 1, akcja: { rodzaj: 'stworz_ze_slowa', ...akcja } }); m.obiekty.push(o({ miejsce: [0, 1, 1], wysokosc: 5 })); }), 'wysokosc'],
    'słowo nie daje flag': [zmien((m) => { const o = (akcja) => ({ id: 'oltarz-slowa', ksztalt: 'plyta', poz: [0, 0, 1], wysokosc: 1, akcja: { rodzaj: 'stworz_ze_slowa', ...akcja } }); m.obiekty.push(o({ miejsce: [0, 1, 1], daje: 'x' })); }), 'nieznane pole „daje”'],
    'spotify: obcy adres': [zmien((m) => { m.spotify = 'https://evil.example/album/4uLU6hMCjMI75M1A2tKUQC'; }), 'spotify: ma być linkiem'],
    'spotify: nie link': [zmien((m) => { m.spotify = { album: 'x' }; }), 'spotify: ma być linkiem'],
    'film: złe ID': [zmien((m) => { m.filmy = [{ id: 'intro', yt: 'abc', gdy: 'wejscie' }]; }), 'filmy[0].yt'],
    'film: obcy adres': [zmien((m) => { m.filmy = [{ id: 'intro', yt: 'https://evil.example/watch?v=dQw4w9WgXcQ', gdy: 'wejscie' }]; }), 'filmy[0].yt'],
    'film: nieznane pole': [zmien((m) => { m.filmy = [{ id: 'intro', yt: 'dQw4w9WgXcQ', gdy: 'wejscie', autoplay: true }]; }), 'nieznane pole „autoplay”'],
    'film: bez gdy': [zmien((m) => { m.filmy = [{ id: 'intro', yt: 'dQw4w9WgXcQ' }]; }), 'dokładnie jeden wyzwalacz'],
    'film: powtórzone id': [zmien((m) => { m.filmy = [{ id: 'a', yt: 'dQw4w9WgXcQ', gdy: 'wejscie' }, { id: 'a', yt: 'dQw4w9WgXcQ', gdy: 'wejscie' }]; }), 'id „a” powtórzone'],
    'film: dwa źródła': [zmien((m) => { m.filmy = [{ id: 'a', yt: 'dQw4w9WgXcQ', plik: 'katalog:filmy/intro.mp4', gdy: 'wejscie' }]; }), 'dokładnie jedno źródło'],
    'film: plik spoza katalogu': [zmien((m) => { m.filmy = [{ id: 'a', plik: '../../sekret.mp4', gdy: 'wejscie' }]; }), 'filmy[0].plik'],
    'film: gdy i przed naraz': [zmien((m) => { m.filmy = [{ id: 'a', plik: 'katalog:filmy/intro.mp4', gdy: 'wejscie', przed: 'x' }]; }), 'dokładnie jeden wyzwalacz'],
    'film: przed nieznanym obiektem': [zmien((m) => { m.filmy = [{ id: 'a', plik: 'katalog:filmy/intro.mp4', przed: 'nie-ma-takiego' }]; }), '„nie-ma-takiego” nie jest obiektem z akcją'],
    'kreator nie ma pól': [zmien((m) => { m.obiekty.push({ id: 'stol-kreatora', ksztalt: 'stol', poz: [0, 0, 1], wysokosc: 0.8, akcja: { rodzaj: 'kreator', po: 'x' } }); }), 'nieznane pole „po”'],
    'brama: jeden cel': [zmien((m) => { const b = (cele, reszta = {}) => ({ id: 'brama', ksztalt: 'plyta', poz: [0, 0, 1], wysokosc: 2, akcja: { rodzaj: 'brama', cele, ...reszta } }); m.obiekty.push(b([{ nazwa: 'Dom', pokoj: 'karczma' }])); }), 'cele: lista 2–6 celów'],
    'brama: cel z dwoma rodzajami': [zmien((m) => { const b = (cele, reszta = {}) => ({ id: 'brama', ksztalt: 'plyta', poz: [0, 0, 1], wysokosc: 2, akcja: { rodzaj: 'brama', cele, ...reszta } }); m.obiekty.push(b([{ nazwa: 'Dom', pokoj: 'karczma' }, { nazwa: 'X', pokoj: 'a', apka: 'teterhia' }])); }), 'dokładnie jedno z: pokoj'],
    'brama: cel bez nazwy': [zmien((m) => { const b = (cele, reszta = {}) => ({ id: 'brama', ksztalt: 'plyta', poz: [0, 0, 1], wysokosc: 2, akcja: { rodzaj: 'brama', cele, ...reszta } }); m.obiekty.push(b([{ nazwa: 'Dom', pokoj: 'karczma' }, { apka: 'teterhia' }])); }), 'cel bramy musi mieć nazwę'],
    'brama: apka jako dowolny adres': [zmien((m) => { const b = (cele, reszta = {}) => ({ id: 'brama', ksztalt: 'plyta', poz: [0, 0, 1], wysokosc: 2, akcja: { rodzaj: 'brama', cele, ...reszta } }); m.obiekty.push(b([{ nazwa: 'Dom', pokoj: 'karczma' }, { nazwa: 'Obca', apka: 'https://zly.example/' }])); }), 'cele[1].apka'],
    'brama: swiat przy apce': [zmien((m) => { const b = (cele, reszta = {}) => ({ id: 'brama', ksztalt: 'plyta', poz: [0, 0, 1], wysokosc: 2, akcja: { rodzaj: 'brama', cele, ...reszta } }); m.obiekty.push(b([{ nazwa: 'Dom', pokoj: 'karczma' }, { nazwa: 'T', apka: 'teterhia', swiat: 'x' }])); }), 'swiat tylko przy pokoj'],
    'brama: pusty zalążek': [zmien((m) => { const b = (cele, reszta = {}) => ({ id: 'brama', ksztalt: 'plyta', poz: [0, 0, 1], wysokosc: 2, akcja: { rodzaj: 'brama', cele, ...reszta } }); m.obiekty.push(b([{ nazwa: 'Dom', pokoj: 'karczma' }, { nazwa: 'Mini', zalazek: '' }])); }), 'zalążek musi mieć tekst'],
    'brama nie daje flag': [zmien((m) => { const b = (cele, reszta = {}) => ({ id: 'brama', ksztalt: 'plyta', poz: [0, 0, 1], wysokosc: 2, akcja: { rodzaj: 'brama', cele, ...reszta } }); m.obiekty.push(b([{ nazwa: 'Dom', pokoj: 'karczma' }, { nazwa: 'Mini', zalazek: 'Wkrótce.' }], { daje: 'x' })); }), 'nieznane pole „daje”'],
    'znicze: jeden w grupie': [zmien((m) => { const z = (n, k, daje) => ({ id: `kula-${n}`, ksztalt: 'kolumna', poz: [n - 2, 0, 1], wysokosc: 3, akcja: { rodzaj: 'znicz', grupa: 'kule', kolejnosc: k, ...(daje ? { daje } : {}) } }); m.obiekty.push(z(1, 1, 'portal')); }), 'co najmniej 2 znicze'],
    'znicz: numer spoza zakresu': [zmien((m) => { const z = (n, k, daje) => ({ id: `kula-${n}`, ksztalt: 'kolumna', poz: [n - 2, 0, 1], wysokosc: 3, akcja: { rodzaj: 'znicz', grupa: 'kule', kolejnosc: k, ...(daje ? { daje } : {}) } }); m.obiekty.push(z(1, 9, 'portal')); }), 'kolejnosc: numer od 1 do 8'],
    'motyw: nieznany materiał': [zmien((m) => { m.motyw = { podloga: 'granit', sciany: 'kamien' }; }), 'motyw.podloga: jeden z: gladka, deski, kamien, tynk, marmur'],
    'pokrętło bez dobrego położenia': [zmien((m) => { const a = { ...{ rodzaj: 'pokretlo', pozycje: ['północ', 'wschód', 'południe', 'zachód'], start: 0, dobra: 2, daje: 'ustawiony' } }; delete a.dobra; m.obiekty[0].akcja = a; }), 'obiekty[0].akcja.dobra'],
};

test('mały pokój przechodzi i dostaje wartości domyślne', () => {
    const w = oczyscManifest(maly());
    assert.equal(w.ok, true, w.bledy.join('\n'));
    assert.equal(w.manifest.swiatla[0].kolor, '#ffaa00', 'kolor sprowadzony do małych liter');
    assert.deepEqual(w.manifest.obiekty[0], { id: 'stol', nazwa: '', bryla: null, ksztalt: 'stol', kolor: null, poz: [1, 0, 1], obrot: 0, wysokosc: 0.8, kolizja: true, akcja: null });
    assert.equal(w.manifest.wyglad.sufit, null);
    assert.equal(w.manifest.muzyka, null);
    assert.deepEqual(oczyscManifest(w.manifest).manifest, w.manifest, 'kanoniczny: drugie czyszczenie nic nie zmienia');
});

test('🗝️ zagadki: dobry łańcuch przechodzi, puste pola znikają, stare akcje bez zmian', () => {
    const w = oczyscManifest(zagadkowy());
    assert.equal(w.ok, true, w.bledy.join('\n'));
    assert.deepEqual(w.manifest.obiekty[1].akcja, { rodzaj: 'zagadka', pytanie: 'Ile latarni?', odpowiedzi: ['Trzy', '3'], podpowiedz: 'Mapa.', po: 'Klik.', wymaga: ['slad-mapy'], zamkniete: 'Najpierw mapa.', daje: 'klucz' });
    assert.equal(w.manifest.skarby[0].daje, 'moneta');
    const opis = oczyscManifest(zmien((m) => { m.obiekty[0].akcja = { rodzaj: 'opis', tekst: 'a', wymaga: [] }; })).manifest.obiekty[0].akcja;
    assert.deepEqual(opis, { rodzaj: 'opis', tekst: 'a' }, 'pusta lista wymaga znika — stare pokoje mają ten sam JSON');
    assert.equal('daje' in oczyscManifest(maly()).manifest.skarby[0], false);
    assert.deepEqual(oczyscManifest(w.manifest).manifest, w.manifest, 'kanoniczny');
});

test('🎨 motyw: domyślne pola uzupełnione, latarnia tylko gdy true, bez motywu = stary JSON', () => {
    const w = oczyscManifest(zmien((m) => {
        m.motyw = { podloga: 'deski', cokol: 'kamien' };
        m.swiatla.push({ id: 'lampa', rodzaj: 'punkt', kolor: '#ffaa55', moc: 3, poz: [0, 2, 0], zasieg: 6, latarnia: true });
        m.swiatla.push({ id: 'lampa-2', rodzaj: 'punkt', kolor: '#ffaa55', moc: 3, poz: [0, 2, 0], zasieg: 6, latarnia: false });
    }));
    assert.equal(w.ok, true, w.bledy.join('\n'));
    assert.deepEqual(w.manifest.motyw, { podloga: 'deski', sciany: 'gladka', cokol: 'kamien', cokolWys: Math.min(1.2, w.manifest.wymiary.wys / 3), belki: false, cienie: false, ekspozycja: 1 });
    assert.equal(w.manifest.swiatla.find((s) => s.id === 'lampa').latarnia, true);
    assert.ok(!('latarnia' in w.manifest.swiatla.find((s) => s.id === 'lampa-2')), 'latarnia: false znika');
    assert.deepEqual(oczyscManifest(w.manifest).manifest, w.manifest, 'kanoniczny');
    assert.ok(!('motyw' in oczyscManifest(maly()).manifest), 'pokój bez motywu nie dostaje pola');
});

test('❄️ Nawa: śnieg 0 znika, kształty zimowe, znikaPo tylko gdy podane; łańcuch zgłasza znikaPo bez flagi', () => {
    const w = oczyscManifest(zmien((m) => {
        m.motyw = { sciany: 'kamien', snieg: 0.6 };
        m.obiekty.push({ id: 'okno', ksztalt: 'witraz', poz: [0, 1, -3.9], wysokosc: 2, kolizja: false });
        m.obiekty.push({ id: 'lod', ksztalt: 'runy', poz: [0, 0, -3.9], wysokosc: 2, kolizja: false, znikaPo: 'runy-stopione' });
    }));
    assert.equal(w.ok, true, w.bledy.join('\n'));
    assert.equal(w.manifest.motyw.snieg, 0.6);
    assert.equal(w.manifest.obiekty.find((o) => o.id === 'lod').znikaPo, 'runy-stopione');
    assert.ok(!('znikaPo' in w.manifest.obiekty.find((o) => o.id === 'okno')));
    assert.deepEqual(oczyscManifest(w.manifest).manifest, w.manifest, 'kanoniczny');
    assert.ok(!('snieg' in oczyscManifest(zmien((m) => { m.motyw = { snieg: 0 }; })).manifest.motyw), 'śnieg 0 znika — Karczma ma ten sam JSON');
    const l = sprawdzLancuch({ start: w.manifest.id, pokoje: new Map([[w.manifest.id, w.manifest]]) });
    assert.ok(l.problemy.some((p) => p.includes('lod: znika po „runy-stopione”')), l.problemy.join('\n'));
});

test('🔁 pokrętło: kanoniczne, łańcuch je liczy; flaga pokrętła dawana też gdzie indziej = problem', () => {
    const pok = (id, daje, x) => ({ id, ksztalt: 'kula', poz: [x, 0, 0], wysokosc: 0.5, akcja: { ...{ rodzaj: 'pokretlo', pozycje: ['północ', 'wschód', 'południe', 'zachód'], start: 0, dobra: 2, daje: 'ustawiony' }, daje } });
    const w = oczyscManifest(zmien((m) => {
        m.obiekty.push(pok('p1', 'p1-ok', -1), pok('p2', 'p2-ok', 1));
        m.obiekty.push({ id: 'wlaz', ksztalt: 'plyta', poz: [0, 0, -3.9], wysokosc: 2, akcja: { rodzaj: 'opis', tekst: 'otwarte', wymaga: ['p1-ok', 'p2-ok'], zamkniete: 'zamknięte', daje: 'wlaz' } });
    }));
    assert.equal(w.ok, true, w.bledy.join('\n'));
    const a = w.manifest.obiekty.find((o) => o.id === 'p1').akcja;
    assert.deepEqual(a, { rodzaj: 'pokretlo', pozycje: ['północ', 'wschód', 'południe', 'zachód'], dobra: 2, start: 0, po: '', daje: 'p1-ok' });
    assert.deepEqual(oczyscManifest(w.manifest).manifest, w.manifest, 'kanoniczny');
    const l = sprawdzLancuch({ start: w.manifest.id, pokoje: new Map([[w.manifest.id, w.manifest]]) });
    assert.deepEqual(l.problemy, []);
    assert.ok(l.flagi.includes('wlaz'));
    // ta sama flaga z drugiego pokrętła i ze skarbu: obrót by ją zabierał
    const zle = oczyscManifest(zmien((m) => {
        m.obiekty.push(pok('p1', 'wspolna', -1), pok('p2', 'wspolna', 1));
        m.obiekty.push({ id: 'kartka', ksztalt: 'kula', poz: [0, 0, 2], wysokosc: 0.3, akcja: { rodzaj: 'opis', tekst: 'x', daje: 'wspolna' } });
    })).manifest;
    const lz = sprawdzLancuch({ start: zle.id, pokoje: new Map([[zle.id, zle]]) });
    assert.ok(lz.problemy.some((p) => p.includes('p2: flagę „wspolna” daje już pokrętło')), lz.problemy.join('\n'));
    assert.ok(lz.problemy.some((p) => p.includes('kartka: daje „wspolna”, a tę flagę zabiera obrót pokrętła')), lz.problemy.join('\n'));
});

test('🧭 kurs: kanoniczny; drzwi za kursem otwarte; pokój za drzwiami z innego świata liczy się jak start', () => {
    const w = oczyscManifest(zmien((m) => {
        m.obiekty.push({ id: 'astro', ksztalt: 'kula', poz: [0, 0, 0], wysokosc: 0.5, akcja: { rodzaj: 'kurs', tarcze: [{ nazwa: 'Róża', pozycje: ['N', 'E', 'S', 'W'], dobra: 1 }, { nazwa: 'Gwiazda', pozycje: ['Polarna', 'Syriusz'], dobra: 0 }], daje: 'kurs' } });
        m.obiekty.push({ id: 'grodz', ksztalt: 'plyta', poz: [0, 0, -3.9], wysokosc: 2, akcja: { rodzaj: 'opis', tekst: 'otwarte', wymaga: ['kurs'], zamkniete: 'zablokowane', daje: 'grodz' } });
    }));
    assert.equal(w.ok, true, w.bledy.join('\n'));
    assert.deepEqual(w.manifest.obiekty.find((o) => o.id === 'astro').akcja, { rodzaj: 'kurs', tarcze: [{ nazwa: 'Róża', pozycje: ['N', 'E', 'S', 'W'], dobra: 1 }, { nazwa: 'Gwiazda', pozycje: ['Polarna', 'Syriusz'], dobra: 0 }], po: '', daje: 'kurs' });
    assert.deepEqual(oczyscManifest(w.manifest).manifest, w.manifest, 'kanoniczny');
    const l = sprawdzLancuch({ start: w.manifest.id, pokoje: new Map([[w.manifest.id, w.manifest]]) });
    assert.deepEqual(l.problemy, []);
    assert.ok(l.flagi.includes('grodz'));
    // ten sam pokój jako drugi w świecie, bez drzwi ze startu: bez wejścia z innego świata zagadka „nie do przejścia”
    const start = { ...oczyscManifest(maly()).manifest, id: 'start' };
    const pokoje = new Map([['start', start], [w.manifest.id, w.manifest]]);
    const bez = sprawdzLancuch({ start: 'start', pokoje });
    assert.ok(bez.problemy.some((p) => p.includes('grodz: wymaga „kurs”')), bez.problemy.join('\n'));
    assert.deepEqual(bez.nieosiagalne, [w.manifest.id]);
    const z = sprawdzLancuch({ start: 'start', pokoje, wejscia: [w.manifest.id, 'nie-ma-takiego'] });
    assert.deepEqual(z.problemy, []);
    assert.deepEqual(z.nieosiagalne, []);
});

test('✨ Ołtarz Słowa: kanoniczny z domyślną wysokością', () => {
    const w = oczyscManifest(zmien((m) => { const o = (akcja) => ({ id: 'oltarz-slowa', ksztalt: 'plyta', poz: [0, 0, 1], wysokosc: 1, akcja: { rodzaj: 'stworz_ze_slowa', ...akcja } }); m.obiekty.push(o({ miejsce: [0, 1.1, 1], po: 'Ołtarz cichnie.' })); }));
    assert.equal(w.ok, true, w.bledy.join('\n'));
    assert.deepEqual(w.manifest.obiekty.find((o) => o.id === 'oltarz-slowa').akcja, { rodzaj: 'stworz_ze_slowa', miejsce: [0, 1.1, 1], wysokosc: 0.9, po: 'Ołtarz cichnie.' });
    assert.deepEqual(oczyscManifest(w.manifest).manifest, w.manifest, 'kanoniczny');
});

test('🌀 brama: kanoniczna, ukończenie, cele-pokoje prowadzą łańcuch (apka i zalążek nie)', () => {
    const w = oczyscManifest(zmien((m) => { const b = (cele, reszta = {}) => ({ id: 'brama', ksztalt: 'plyta', poz: [0, 0, 1], wysokosc: 2, akcja: { rodzaj: 'brama', cele, ...reszta } }); m.obiekty.push(b([{ nazwa: 'Dalej', opis: 'Drugi pokój', pokoj: 'drugi' }, { nazwa: 'Wyspy', apka: 'teterhia-wieczna-saga' }, { nazwa: 'Mini', zalazek: 'Tu się zacznie.' }], { ukonczenie: 'prolog', wymaga: ['klucz'], zamkniete: 'Śpi.' })); m.obiekty.push({ id: 'klucznik', ksztalt: 'plyta', poz: [1, 0, 1], wysokosc: 1, akcja: { rodzaj: 'opis', tekst: 'Masz klucz.', daje: 'klucz' } }); }));
    assert.equal(w.ok, true, w.bledy.join('\n'));
    assert.deepEqual(w.manifest.obiekty.find((o) => o.id === 'brama').akcja, { rodzaj: 'brama', tytul: '', cele: [{ nazwa: 'Dalej', opis: 'Drugi pokój', pokoj: 'drugi', swiat: null }, { nazwa: 'Wyspy', opis: '', apka: 'teterhia-wieczna-saga' }, { nazwa: 'Mini', opis: '', zalazek: 'Tu się zacznie.' }], ukonczenie: 'prolog', wymaga: ['klucz'], zamkniete: 'Śpi.' });
    assert.deepEqual(oczyscManifest(w.manifest).manifest, w.manifest, 'kanoniczna');
    const drugi = { ...w.manifest, id: 'drugi', obiekty: [] };
    const l = sprawdzLancuch({ start: w.manifest.id, pokoje: new Map([[w.manifest.id, w.manifest], ['drugi', drugi]]) });
    assert.deepEqual(l.nieosiagalne, []);
    assert.deepEqual(l.problemy, []);
    const bezKlucza = { ...w.manifest, obiekty: w.manifest.obiekty.filter((o) => o.id !== 'klucznik') };
    assert.deepEqual(sprawdzLancuch({ start: w.manifest.id, pokoje: new Map([[w.manifest.id, bezKlucza], ['drugi', drugi]]) }).nieosiagalne, ['drugi']);
});

test('🕯️ znicze: kanoniczne (kolejność w manifeście dowolna), marmur w motywie, łańcuch zna flagę ostatniego', () => {
    const w = oczyscManifest(zmien((m) => { const z = (n, k, daje) => ({ id: `kula-${n}`, ksztalt: 'kolumna', poz: [n - 2, 0, 1], wysokosc: 3, akcja: { rodzaj: 'znicz', grupa: 'kule', kolejnosc: k, ...(daje ? { daje } : {}) } }); m.obiekty.push(z(3, 3, 'portal'), z(1, 1), z(2, 2)); m.motyw = { podloga: 'marmur', sciany: 'kamien' }; }));
    assert.equal(w.ok, true, w.bledy.join('\n'));
    assert.deepEqual(w.manifest.obiekty.find((o) => o.id === 'kula-3').akcja, { rodzaj: 'znicz', grupa: 'kule', kolejnosc: 3, po: '', daje: 'portal' });
    assert.equal(w.manifest.motyw.podloga, 'marmur');
    assert.deepEqual(oczyscManifest(w.manifest).manifest, w.manifest, 'kanoniczny');
    const z = oczyscManifest({ ...w.manifest, obiekty: [...w.manifest.obiekty, { id: 'wrota', ksztalt: 'plyta', poz: [0, 0, 0], wysokosc: 2, akcja: { rodzaj: 'opis', tekst: 'Otwarte.', wymaga: ['portal'] } }] }).manifest;
    assert.deepEqual(sprawdzLancuch({ start: z.id, pokoje: new Map([[z.id, z]]) }).problemy, []);
});

test('⚗️ receptura: kanoniczna (składnik może wrócić w kolejności), łańcuch zna jej flagę', () => {
    const w = oczyscManifest(zmien((m) => { m.obiekty.push({ id: 'kociol', ksztalt: 'kula', poz: [1, 0, 1], wysokosc: 0.8, akcja: { rodzaj: 'receptura', skladniki: ['Sól', 'Rtęć', 'Siarka'], kolejnosc: [0, 1, 2], daje: 'eliksir' } }); m.obiekty.at(-1).akcja.kolejnosc = [2, 0, 2]; }));
    assert.equal(w.ok, true, w.bledy.join('\n'));
    const a = w.manifest.obiekty.at(-1).akcja;
    assert.deepEqual(a, { rodzaj: 'receptura', skladniki: ['Sól', 'Rtęć', 'Siarka'], kolejnosc: [2, 0, 2], po: '', daje: 'eliksir' });
    assert.deepEqual(oczyscManifest(w.manifest).manifest, w.manifest, 'kanoniczny');
    const z = oczyscManifest({ ...w.manifest, obiekty: [...w.manifest.obiekty, { id: 'drzwi-dalej', ksztalt: 'plyta', poz: [0, 0, 0], wysokosc: 2, akcja: { rodzaj: 'opis', tekst: 'Otwarte.', wymaga: ['eliksir'] } }] }).manifest;
    assert.deepEqual(sprawdzLancuch({ start: z.id, pokoje: new Map([[z.id, z]]) }).problemy, []);
});

test('🔆 wiązki: kanoniczne (kolor domyślny, puste wymaga znika, pokój bez wiązek bez pola); łańcuch łapie wiązkę, która nie zaświeci', () => {
    const w = oczyscManifest(zmien((m) => {
        m.obiekty.push({ id: 'lustro', ksztalt: 'kula', poz: [1, 0, 1], wysokosc: 0.5, akcja: { rodzaj: 'pokretlo', pozycje: ['N', 'E'], dobra: 1, daje: 'lustro' } });
        m.wiazki = [{ id: 'w1', od: [0, 1, 0], do: [1, 1, 1] }, { id: 'w2', od: [1, 1, 1], do: [2, 1, 0], kolor: '#FFAA00', wymaga: ['lustro'] }];
    }));
    assert.equal(w.ok, true, w.bledy.join('\n'));
    assert.deepEqual(w.manifest.wiazki, [{ id: 'w1', od: [0, 1, 0], do: [1, 1, 1], kolor: '#ffd27a' }, { id: 'w2', od: [1, 1, 1], do: [2, 1, 0], kolor: '#ffaa00', wymaga: ['lustro'] }]);
    assert.deepEqual(oczyscManifest(w.manifest).manifest, w.manifest, 'kanoniczny');
    assert.equal('wiazki' in oczyscManifest(zmien((m) => { m.wiazki = []; })).manifest, false);
    const l = sprawdzLancuch({ start: w.manifest.id, pokoje: new Map([[w.manifest.id, w.manifest]]) });
    assert.deepEqual(l.problemy, []);
    const zla = oczyscManifest({ ...w.manifest, wiazki: [{ ...w.manifest.wiazki[1], wymaga: ['lustor'] }] }).manifest;
    const z = sprawdzLancuch({ start: zla.id, pokoje: new Map([[zla.id, zla]]) });
    assert.ok(z.problemy.some((p) => p.includes('wiązka w2') && p.includes('nigdy nie zaświeci')), z.problemy.join('\n'));
});

test('🗝️ odpowiedź: bez wielkich liter, polskich znaków i nadmiarowych spacji', () => {
    assert.equal(naOdpowiedz('  Łódź   ŻÓŁW '), 'lodz zolw');
    assert.equal(naOdpowiedz('Trzy'), naOdpowiedz('trzy'));
});

test('🗝️ łańcuch: da się przejść; brakująca flaga i flaga za zamkniętymi drzwiami to problemy', () => {
    const m = oczyscManifest(zagadkowy()).manifest;
    const drugi = { ...oczyscManifest(zmien((x) => { x.id = 'drugi'; x.obiekty = [{ id: 'skrzynka', ksztalt: 'skrzynia', poz: [0, 0, 0], wysokosc: 0.5, akcja: { rodzaj: 'opis', tekst: 'Pusto.', daje: 'mapa-drugiego' } }]; x.skarby = []; })).manifest };
    m.obiekty.push({ ...m.obiekty[2], id: 'drzwi-dalej', akcja: { rodzaj: 'przejscie', pokoj: 'drugi', swiat: null, wymaga: ['klucz'] } });
    let w = sprawdzLancuch({ start: 'proba', pokoje: new Map([['proba', m], ['drugi', drugi]]) });
    assert.deepEqual(w.problemy, []);
    assert.deepEqual(w.flagi, ['klucz', 'mapa-drugiego', 'moneta', 'slad-mapy']);
    assert.deepEqual(w.osiagalne, ['drugi', 'proba']);
    // flaga, której nic nie daje
    const zly = structuredClone(m);
    zly.obiekty[1].akcja.wymaga = ['zloty-klucz'];
    w = sprawdzLancuch({ start: 'proba', pokoje: new Map([['proba', zly], ['drugi', drugi]]) });
    assert.ok(w.problemy.some((p) => p.startsWith('proba/kufer: wymaga „zloty-klucz”') && p.includes('nic nie daje')), w.problemy.join('\n'));
    assert.ok(w.problemy.some((p) => p.startsWith('proba/drzwi:')), 'za kuferem: drzwi też zamknięte na zawsze');
    assert.deepEqual(w.nieosiagalne, ['drugi']);
    // flaga jest, ale za drzwiami, które ona sama otwiera (koło)
    const kolo = structuredClone(m);
    kolo.obiekty.find((o) => o.id === 'drzwi-dalej').akcja.wymaga = ['mapa-drugiego'];
    w = sprawdzLancuch({ start: 'proba', pokoje: new Map([['proba', kolo], ['drugi', drugi]]) });
    assert.ok(w.problemy.some((p) => p.startsWith('proba/drzwi-dalej') && p.includes('do czego gracz nie dojdzie')), w.problemy.join('\n'));
});

for (const [nazwa, [wejscie, oczekiwane]] of Object.entries(ZLE)) {
    test(`odrzuca: ${nazwa}`, () => {
        const w = oczyscManifest(wejscie);
        assert.equal(w.ok, false);
        assert.equal(w.manifest, null);
        assert.ok(w.bledy.some((b) => b.includes(oczekiwane)), `brak „${oczekiwane}” w: ${w.bledy.join(' | ')}`);
        assert.ok(w.bledy.length <= LIMITY.bledow);
    });
}

test('bliźniak: oczyscManifest mostu = oczyscManifest gry (wynik i komunikaty)', { skip: !jestGra && 'brak gry swiaty-katedry obok Katedry' }, async () => {
    const gra = await import(pathToFileURL(PLIK_GRY).href);   // Node 25: TypeScript bez typów
    const karczma = JSON.parse(await fs.readFile(KARCZMA, 'utf8'));
    const inne = [];
    for (const s of fsSync.readdirSync(path.join(GRA, 'public', 'swiaty'))) for (const f of fsSync.readdirSync(path.join(GRA, 'public', 'swiaty', s, 'pokoje'))) inne.push(JSON.parse(fsSync.readFileSync(path.join(GRA, 'public', 'swiaty', s, 'pokoje', f), 'utf8')));
    const wejscia = [maly(), zagadkowy(), karczma, ...inne, ...Object.values(ZLE).map(([w]) => w), undefined, 42, { format: 'pokoj-1' }];
    for (const w of wejscia) assert.deepEqual(oczyscManifest(w), gra.oczyscManifest(w), JSON.stringify(w)?.slice(0, 200));
    for (const k of ['FORMAT', 'LIMITY', 'KSZTALTY', 'MATERIALY', 'RODZAJE_SWIATLA', 'RODZAJE_AKCJI']) {
        assert.equal(gra.naOdpowiedz('  Łódź ŻÓŁW '), naOdpowiedz('  Łódź ŻÓŁW '), 'odpowiedź liczona tak samo');
        assert.deepEqual(gra[k], (await import('../services/SwiatyKatedry.js'))[k], `stała ${k}`);
    }
});

test('🎲 kreator: kanoniczny (tylko rodzaj), zamknięcie jak każda akcja', () => {
    const w = oczyscManifest(zmien((m) => { m.obiekty.push({ id: 'stol-kreatora', ksztalt: 'stol', poz: [0, 0, 1], wysokosc: 0.8, akcja: { rodzaj: 'kreator' } }); }));
    assert.equal(w.ok, true, w.bledy.join(' | '));
    assert.deepEqual(w.manifest.obiekty.find((o) => o.id === 'stol-kreatora').akcja, { rodzaj: 'kreator' });
});

test('🎧🎬 spotify i filmy: kanoniczne (link → open.spotify.com/<rodzaj>/<id>, link YouTube → ID), bez pól = stary JSON; łańcuch łapie scenę, która nie ruszy', async () => {
    const w = oczyscManifest(zmien((m) => {
        m.spotify = 'https://open.spotify.com/intl-pl/album/4uLU6hMCjMI75M1A2tKUQC?si=abc';
        m.filmy = [
            { id: 'intro', yt: 'https://youtu.be/dQw4w9WgXcQ?t=3', gdy: 'wejscie' },
            { id: 'portal', yt: 'https://www.youtube.com/watch?feature=x&v=dQw4w9WgXcQ', gdy: 'nikt-nie-daje', tytul: 'Portal' },
        ];
    }));
    assert.equal(w.ok, true, w.bledy.join(' | '));
    assert.equal(w.manifest.spotify, 'https://open.spotify.com/album/4uLU6hMCjMI75M1A2tKUQC');
    assert.deepEqual(w.manifest.filmy, [{ id: 'intro', yt: 'dQw4w9WgXcQ', gdy: 'wejscie', tytul: '' }, { id: 'portal', yt: 'dQw4w9WgXcQ', gdy: 'nikt-nie-daje', tytul: 'Portal' }]);
    assert.equal(oczyscManifest(zmien((m) => { m.spotify = 'spotify:track:4uLU6hMCjMI75M1A2tKUQC'; })).manifest.spotify, 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC');
    const bez = oczyscManifest(zmien((m) => { m.spotify = null; m.filmy = []; }));
    assert.equal('spotify' in bez.manifest || 'filmy' in bez.manifest, false);
    const l = sprawdzLancuch({ start: w.manifest.id, pokoje: new Map([[w.manifest.id, w.manifest]]) });
    assert.deepEqual(l.problemy.filter((p) => p.includes('film')), [`${w.manifest.id}/film portal: rusza po „nikt-nie-daje”, a tego nie da się zdobyć — nigdy nie ruszy`]);
    if (jestGra) {
        const gra = await import(pathToFileURL(PLIK_GRY).href);
        assert.deepEqual(gra.oczyscManifest(JSON.parse(JSON.stringify(w.manifest))), oczyscManifest(w.manifest), 'bliźniak');
        const lgra = await import(pathToFileURL(path.join(GRA, 'src', 'silnik', 'lancuch.ts')).href);
        assert.deepEqual(lgra.sprawdzLancuch({ start: w.manifest.id, pokoje: new Map([[w.manifest.id, w.manifest]]) }), l, 'bliźniak łańcucha');
        // pokój gracza (link Kreatora) nie niesie ani Spotify, ani filmów
        const G = await import(pathToFileURL(path.join(GRA, 'src', 'silnik', 'generator.ts')).href);
        const p = G.generujPokoj({ motyw: 'zima', mechaniki: ['zagadka'], ziarno: 5 }).manifest;
        const zle = G.sprawdzPokojGracza({ ...p, spotify: w.manifest.spotify, filmy: [{ id: 'x', yt: 'dQw4w9WgXcQ', gdy: 'wejscie' }] });
        assert.equal(zle.ok, false);
        assert.ok(zle.bledy.some((b) => b.startsWith('spotify')) && zle.bledy.some((b) => b.startsWith('filmy')), zle.bledy.join(' | '));
    }
});

test('🎬 klip z katalogu przed akcją: kanoniczny (plik + przed), łańcuch go nie liczy; Ołtarz i Portal mają swoje sceny', async () => {
    const w = oczyscManifest(zmien((m) => {
        m.obiekty.push({ id: 'oltarz-proby', ksztalt: 'plyta', poz: [0, 0, 1], wysokosc: 1, akcja: { rodzaj: 'opis', tekst: 'Cisza.' } });
        m.filmy = [{ id: 'scena', plik: 'katalog:filmy/oltarz.mp4', przed: 'oltarz-proby', tytul: 'Scena' }];
    }));
    assert.equal(w.ok, true, w.bledy.join(' | '));
    const z = w.manifest.obiekty.find((o) => o.akcja);
    assert.deepEqual(w.manifest.filmy, [{ id: 'scena', plik: 'katalog:filmy/oltarz.mp4', przed: z.id, tytul: 'Scena' }]);
    const l = sprawdzLancuch({ start: w.manifest.id, pokoje: new Map([[w.manifest.id, w.manifest]]) });
    assert.equal(l.problemy.some((p) => p.includes('film')), false);
    if (jestGra) {
        const gra = await import(pathToFileURL(PLIK_GRY).href);
        assert.deepEqual(gra.oczyscManifest(JSON.parse(JSON.stringify(w.manifest))), w, 'bliźniak');
        const czytaj = (p) => JSON.parse(fsSync.readFileSync(path.join(GRA, 'public', 'swiaty', 'one-jo-puso', 'pokoje', `${p}.json`), 'utf8'));
        assert.equal(czytaj('mini-katedra').filmy?.find((f) => f.przed === 'oltarz-slowa')?.plik, 'katalog:filmy/oltarz.mp4');
        assert.equal(czytaj('sala-portalu').filmy?.find((f) => f.przed === 'portal')?.plik, 'katalog:filmy/portal.mp4');
    }
});

/** Pokoje z Kreatora gry (src/silnik/generator.ts): `n` ziaren na motyw, mechaniki po kolei w parach i pojedynczo. */
async function pokojeKreatora(n) {
    const G = await import(pathToFileURL(path.join(GRA, 'src', 'silnik', 'generator.ts')).href);
    const wynik = [];
    for (const motyw of G.ID_MOTYWOW) for (let s = 0; s < n; s++) {
        const a = G.MECHANIKI[s % 7], b = G.MECHANIKI[(s * 3 + 1 + Math.floor(s / 7)) % 7];
        const mechaniki = s % 3 === 0 || a === b ? [a] : [a, b];
        const z = { motyw, mechaniki, ziarno: (s * 2654435761) >>> 0 };
        wynik.push({ z, w: G.generujPokoj(z) });
    }
    return { G, wynik };
}

test('bliźniak: sprawdzLancuch mostu = sprawdzLancuch gry (światy z dysku i pokoje Kreatora)', { skip: !jestGra && 'brak gry swiaty-katedry obok Katedry' }, async () => {
    const gra = await import(pathToFileURL(path.join(GRA, 'src', 'silnik', 'lancuch.ts')).href);
    const swiaty = fsSync.readdirSync(path.join(GRA, 'public', 'swiaty'));
    for (const s of swiaty) {
        const pokoje = new Map();
        for (const f of fsSync.readdirSync(path.join(GRA, 'public', 'swiaty', s, 'pokoje'))) {
            const w = oczyscManifest(JSON.parse(fsSync.readFileSync(path.join(GRA, 'public', 'swiaty', s, 'pokoje', f), 'utf8')));
            if (w.ok) pokoje.set(w.manifest.id, w.manifest);
        }
        const start = JSON.parse(fsSync.readFileSync(path.join(GRA, 'public', 'swiaty', s, 'swiat.json'), 'utf8')).start;
        assert.deepEqual(gra.sprawdzLancuch({ start, pokoje }), sprawdzLancuch({ start, pokoje }), s);
        assert.deepEqual(gra.sprawdzLancuch({ start: 'nie-ma', pokoje, wejscia: [...pokoje.keys()].slice(0, 1) }), sprawdzLancuch({ start: 'nie-ma', pokoje, wejscia: [...pokoje.keys()].slice(0, 1) }), `${s} z wejściem`);
    }
    const { wynik } = await pokojeKreatora(20);
    for (const { w } of wynik) {
        const m = structuredClone(w.manifest);
        const zepsuty = structuredClone(m);
        zepsuty.obiekty[0].akcja.wymaga = ['nikt-tego-nie-daje'];
        for (const x of [m, zepsuty]) assert.deepEqual(gra.sprawdzLancuch({ start: x.id, pokoje: new Map([[x.id, x]]) }), sprawdzLancuch({ start: x.id, pokoje: new Map([[x.id, x]]) }), x.id);
    }
});

test('🎲 Kreator: 1000 ziaren × 7 motywów — walidator MOSTU, łańcuch MOSTU, bryły w Składnicy, muzyka w bibliotece', { skip: !jestGra && 'brak gry swiaty-katedry obok Katedry' }, async () => {
    const { G, wynik } = await pokojeKreatora(1000);
    const skladnica = process.env.OTAKOS_SKLADNICA || path.join(process.cwd(), '_OtakOs_Assety');
    const muzyka = process.env.OTAKOS_MUZYKA || path.join(process.cwd(), '_OtakOs_Muzyka');
    const bryly = new Set(), utwory = new Set(), bledy = [];
    let proby = 0;
    for (const { z, w } of wynik) {
        if (!w.ok) { bledy.push(`${G.kodPokoju(z)}: ${w.bledy.join(' | ')}`); continue; }
        proby += w.proby;
        // walidator i łańcuch MOSTU (niezależna implementacja od tej, którą sprawdzał generator)
        const m = oczyscManifest(JSON.parse(JSON.stringify(w.manifest)));
        if (!m.ok) { bledy.push(`${w.kod}: most odrzuca: ${m.bledy[0]}`); continue; }
        assert.deepEqual(m.manifest, w.manifest, `${w.kod}: manifest kanoniczny`);
        const l = sprawdzLancuch({ start: m.manifest.id, pokoje: new Map([[m.manifest.id, m.manifest]]) });
        if (l.problemy.length) bledy.push(`${w.kod}: ${l.problemy[0]}`);
        const drzwi = m.manifest.obiekty.find((o) => o.akcja?.rodzaj === 'przejscie');
        assert.ok(drzwi?.akcja.wymaga?.length, `${w.kod}: drzwi zamknięte zagadkami`);
        assert.ok(drzwi.akcja.wymaga.every((f) => l.flagi.includes(f)), `${w.kod}: drzwi da się otworzyć`);
        for (const o of [...m.manifest.obiekty, ...m.manifest.skarby]) if (o.bryla) bryly.add(o.bryla);
        utwory.add(m.manifest.muzyka.plik);
        assert.ok(JSON.stringify(m.manifest).length < 12_000, `${w.kod}: pokój mały (link)`);
    }
    assert.deepEqual(bledy.slice(0, 10), [], `${bledy.length} pokojów nie przeszło`);
    assert.equal(wynik.length, 7000);
    for (const b of bryly) { const [, id, plik] = b.match(/^skladnica:bryly\/([^/]+)\/(.+)$/); assert.ok(fsSync.existsSync(path.join(skladnica, 'bryly', id, plik)), `bryła ${b}`); }
    for (const u of utwory) assert.ok(fsSync.existsSync(path.join(muzyka, u.replace(/^muzyka:/, ''))), `muzyka ${u}`);
    assert.ok(proby / wynik.length < 3, `średnio prób: ${proby / wynik.length}`);
    // ten sam kod = ten sam pokój
    const { w: pierwszy } = wynik[123];
    assert.deepEqual(G.generujPokoj(G.czytajKod(pierwszy.kod)).manifest, pierwszy.manifest);
});

const SWIATY = path.join(GRA, 'public', 'swiaty');
const MUZYKA = process.env.OTAKOS_MUZYKA || path.join(process.cwd(), '_OtakOs_Muzyka');
const czytaj = async (p) => JSON.parse(await fs.readFile(p, 'utf8'));

test('każdy pokój każdego świata: manifest przechodzi, dialogi, przejścia, bryły i muzyka istnieją', { skip: !jestGra && 'brak gry swiaty-katedry obok Katedry' }, async () => {
    const swiaty = (await fs.readdir(SWIATY, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
    assert.ok(swiaty.length >= 3, `światy: ${swiaty.join(', ')}`);
    const pokoje = new Map();   // "swiat/pokoj" → manifest
    for (const s of swiaty) {
        const swiat = await czytaj(path.join(SWIATY, s, 'swiat.json'));
        assert.equal(swiat.id, s, `${s}/swiat.json: id`);
        for (const plik of (await fs.readdir(path.join(SWIATY, s, 'pokoje'))).filter((f) => !f.endsWith('.en.json'))) {   // .en.json = nakładka tłumaczenia, nie pokój
            const w = oczyscManifest(await czytaj(path.join(SWIATY, s, 'pokoje', plik)));
            assert.equal(w.ok, true, `${s}/${plik}:\n${w.bledy.join('\n')}`);
            assert.equal(`${w.manifest.swiat}/${w.manifest.id}.json`, `${s}/${plik}`, 'manifest zgodny z położeniem pliku');
            pokoje.set(`${s}/${w.manifest.id}`, w.manifest);
        }
        assert.ok(pokoje.has(`${s}/${swiat.start}`), `${s}: pokój startowy ${swiat.start}`);
        for (const p of swiat.pokoje ?? []) assert.ok(pokoje.has(`${s}/${p}`), `${s}: pokój z listy ${p}`);
    }
    const jestSkladnica = fsSync.existsSync(path.join(SKLADNICA, 'bryly'));
    const jestMuzyka = fsSync.existsSync(MUZYKA);
    for (const [gdzie, m] of pokoje) {
        const dialogi = await czytaj(path.join(SWIATY, m.swiat, 'dialogi.json')).catch(() => ({}));
        for (const o of m.obiekty) {
            const a = o.akcja;
            if (a?.rodzaj === 'dialog') {
                const d = dialogi[a.dialog];
                assert.ok(d?.wezly?.[d.start], `${gdzie}/${o.id}: dialog „${a.dialog}” z węzłem startowym`);
                for (const [n, wezel] of Object.entries(d.wezly)) for (const op of wezel.opcje ?? []) {
                    assert.ok(op.dalej === null || d.wezly[op.dalej], `${gdzie}: dialog ${a.dialog}/${n} → „${op.dalej}” nie istnieje`);
                }
            }
            if (a?.rodzaj === 'przejscie') assert.ok(pokoje.has(`${a.swiat ?? m.swiat}/${a.pokoj}`), `${gdzie}/${o.id}: przejście donikąd (${a.swiat ?? m.swiat}/${a.pokoj})`);
        }
        if (jestSkladnica) for (const b of [...m.obiekty, ...m.skarby].map((o) => o.bryla).filter(Boolean)) {
            const [, id, plik] = b.match(/^skladnica:bryly\/([^/]+)\/(.+)$/);
            assert.ok(fsSync.existsSync(path.join(SKLADNICA, 'bryly', id, plik)), `${gdzie}: brak w Składnicy: ${b}`);
        }
        if (jestMuzyka && m.muzyka) assert.ok(fsSync.existsSync(path.join(MUZYKA, m.muzyka.plik.replace(/^muzyka:/, ''))), `${gdzie}: brak muzyki ${m.muzyka.plik}`);
    }
});
