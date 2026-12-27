import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    wyczyscZapytanieSciezki,
    czyWklejonoSciezke,
    czyUtworPasuje,
    folderUtworu,
} from '../lib/musicSearch.ts';

const TRACKI = [
    {
        id: '1',
        title: 'The Simple Light (0.00G Christmas) 1',
        filename: 'The Simple Light (0.00G Christmas) 1.mp3',
    },
    {
        id: '2',
        title: '7 Krople Wiatru',
        filename: "OtakOS RADIO Album's/7 Krople Wiatru/01_Krople.mp3",
    },
    {
        id: '3',
        title: 'Bitt Tw2 B',
        filename: 'Bitt Tw2 B.mp3',
    },
    {
        id: '4',
        title: 'Aranż Joanny — Świąteczny',
        filename: 'Aranże Joanny/Aranz_Joanny_Swiateczny.wav',
    },
];

test('wklejenie pełnej ścieżki Windows w cudzysłowach znajduje utwór w katalogu głównym', () => {
    const sciezka = '"F:\\5 stars\\TeO STUDIO\\TeO App HuB\\ToO APP\\TeO_Genesis\\_OtakOs_Muzyka\\The Simple Light (0.00G Christmas) 1.mp3"';
    assert.equal(czyWklejonoSciezke(sciezka), true);
    assert.equal(wyczyscZapytanieSciezki(sciezka), 'The Simple Light (0.00G Christmas) 1.mp3');

    const znalezione = TRACKI.filter(t => czyUtworPasuje(t, sciezka));
    assert.deepEqual(znalezione.map(t => t.id), ['1']);
});

test('wklejenie ścieżki Windows z podfolderu zachowuje podfolder i dopasowuje właściwy utwór', () => {
    const sciezka = 'F:\\TeO_Genesis\\_OtakOs_Muzyka\\OtakOS RADIO Album\'s\\7 Krople Wiatru\\01_Krople.mp3';
    assert.equal(wyczyscZapytanieSciezki(sciezka), "OtakOS RADIO Album's/7 Krople Wiatru/01_Krople.mp3");
    const znalezione = TRACKI.filter(t => czyUtworPasuje(t, sciezka));
    assert.deepEqual(znalezione.map(t => t.id), ['2']);
});

test('wyszukiwanie wielowyrazowe i bez polskich znaków znajduje właściwy utwór', () => {
    assert.deepEqual(TRACKI.filter(t => czyUtworPasuje(t, 'simple christmas')).map(t => t.id), ['1']);
    assert.deepEqual(TRACKI.filter(t => czyUtworPasuje(t, 'light 1')).map(t => t.id), ['1']);
    assert.deepEqual(TRACKI.filter(t => czyUtworPasuje(t, 'aranz swiateczny')).map(t => t.id), ['4']);
    assert.deepEqual(TRACKI.filter(t => czyUtworPasuje(t, 'otakos krople')).map(t => t.id), ['2']);
    assert.deepEqual(TRACKI.filter(t => czyUtworPasuje(t, 'nieistniejacy utwor')).map(t => t.id), []);
});

test('folderUtworu rozpoznaje katalog główny i podfoldery', () => {
    assert.equal(folderUtworu('The Simple Light (0.00G Christmas) 1.mp3'), 'katalog główny');
    assert.equal(folderUtworu("OtakOS RADIO Album's/7 Krople Wiatru/01_Krople.mp3"), "OtakOS RADIO Album's/7 Krople Wiatru");
    assert.equal(folderUtworu('Aranże Joanny\\plik.wav'), 'Aranże Joanny');
});
