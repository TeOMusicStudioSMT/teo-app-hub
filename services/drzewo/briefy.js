/**
 * 📋 Briefy studiów na Żywym Drzewie Katedry (Suweren 2026-12-25). Gry mają GDD, studia mają brief: po co są, co już działa
 * i czego pilnujemy. Tekst z kodu i historii repozytoriów (stan na 25.12.2026), nie z planów.
 *
 * `kierunki` to propozycje na start. Drzewo pokazuje je, dopóki Suweren niczego w nich nie zmieni; od pierwszej zmiany
 * lista żyje w `_OtakOs_Wymiar/drzewo-katedry/wezly/<id>.json` i ten plik już jej nie rusza.
 */
export const BRIEFY = {
    story: {
        cel: 'Zamienia pomysł w opowieść, którą można obejrzeć, wysłuchać albo przeczytać: od Rękopisu, przez kadry i montaż, po spektakl i książkę.',
        sekcje: [
            { nazwa: 'Co już działa', tekst: 'Reżyser i Tablica Produkcji prowadzą serial odcinek po odcinku. Montażownia skleja materiał z klockami Startu i Endu. Aktorzy mają głosy, wywiady i sceny dialogowe. Teatr Opodysku gra utwór z kadrami i świetlistą partyturą, a Żywe Księgi składają opowieść w książkę z narracją.' },
            { nazwa: 'Dokąd to idzie', tekst: 'Gotowe filmy czekają na Twoje ✓ przed YouTube. Księgi i spektakle trafiają do Wypożyczalni na teostory.studio.' },
            { nazwa: 'Czego pilnujemy', tekst: 'Liczenie domyślnie na Twojej karcie, chmura tylko na wyraźny wybór. Słowa autora zostają słowami autora. Nic nie wychodzi publicznie bez Twojej zgody.' },
        ],
        kierunki: ['Ruch ust aktorów w Scenach dialogowych. W Studiu Podcastu już działa, tu postać mówi z nieruchomą twarzą.', 'Storyboard dla utworów z Boxów. Teatr gra je bez własnych kadrów, bo storyboard powstaje dziś tylko z tekstu stacji.', 'Opis studia w README. Dziś leży tam szablon Vite, z którego nikt nie dowie się, czym jest TeO Story.'],
    },
    music: {
        cel: 'Miejsce, w którym powstaje muzyka Katedry: grasz sam, z Joanną albo zlecasz utwór, a potem doprowadzasz go do brzmienia na wydanie.',
        sekcje: [
            { nazwa: 'Co już działa', tekst: 'Jam z Joanną na klawiaturze MIDI z padami. Joanna układa ze szkicu pełny aranż. SoundCraft miksuje, robi mastering i oddaje stemy. Warsztat przedłuża i przerabia utwory. Suno działa przez konto Katedry, a Wizualizer rysuje partyturę 0.00G z dźwięku.' },
            { nazwa: 'Dokąd to idzie', tekst: 'Biblioteka Katedry karmi Taneczne Starcie, Radio Latarni, gry i filmy. Wybrane albumy grają w Jukeboxie na teostory.studio.' },
            { nazwa: 'Czego pilnujemy', tekst: 'Oryginał nagrania zostaje nietknięty, przeróbka ląduje obok. Kredyty Suno i pobrania wydajesz Ty. Nuty liczy kod, model wybiera tylko drogę.' },
        ],
        kierunki: ['Melodia zanucona do mikrofonu zamieniona na nuty dla Joanny.', 'Kafelek „Suno/Udio Bridge” obiecuje Udio, a podłączone jest tylko Suno. Zmienić nazwę albo podłączyć.', 'Opis studia w README. Dziś leży tam szablon Vite.'],
    },
    fashion: {
        cel: 'Ubiera postacie Katedry w prawdziwe rzeczy: od grafiki i kroju po pliki dla drukarni i produkt w sklepie.',
        sekcje: [
            { nazwa: 'Co już działa', tekst: 'Kolekcja 360° rysuje przód, plecy z opowieścią i rękawy. Szwalnia sprawdza, czy grafika mieści się na materiale. Bestsellery Printful mają pliki w wymiarach z ich katalogu, także na nadruk na całej powierzchni. Dla Shopify powstaje gotowy plik importu, osobno na święta i promocje.' },
            { nazwa: 'Dokąd to idzie', tekst: 'Kolekcje idą do sklepu jako szkice produktów, na pokaz Zebrra Fashion i na Wystawę.' },
            { nazwa: 'Czego pilnujemy', tekst: 'Produkt publikujesz Ty. Plik do druku ma 300 DPI i leży osobno od zdjęcia do sklepu. Każda postać ma własną historię na plecach.' },
        ],
        kierunki: ['Kolekcja na Walentynki: wspólna grafika dwóch postaci zamiast dopisku do pojedynczej.', 'README mówi „nie ma kodu”, a studio od dawna działa. Napisać go od nowa.'],
    },
    app: {
        cel: 'Opisujesz narzędzie zwykłym zdaniem, a Kodeks pisze je, uruchamia, sprawdza w przeglądarce i poprawia.',
        sekcje: [
            { nazwa: 'Co już działa', tekst: 'Widok „Kodeks buduje”: projekt, kolejne kroki, podgląd i cofnięcie zmiany. Silnik wybierasz sam, na start jest lokalny, a Claude i Gemini działają po dodaniu klucza. Obok jest starszy kreator projektów i mapa sieci Katedr.' },
            { nazwa: 'Dokąd to idzie', tekst: 'Gotowa aplikacja zostaje w Katedrze i otwiera się z mostu, jak gry.' },
            { nazwa: 'Czego pilnujemy', tekst: 'Kod trafia do projektu dopiero wtedy, gdy się buduje i działa w przeglądarce. Wysłanie kodu do chmury to Twój wybór.' },
        ],
        kierunki: ['Darmowa pula modeli na liście silników Kodeksa.', 'Gotowa aplikacja jako liść na tym Drzewie, z własnym węzłem.', 'Opis studia w README. Dziś leży tam szablon Vite.'],
    },
};
export default BRIEFY;
