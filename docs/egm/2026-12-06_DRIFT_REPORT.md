# Drift report — CLAUDE.md (wycinek) · 2026-12-06

_Złota rybka: recenzent bez kontekstu rozmowy (EGM drift report)._

Wybór: punkty „Mapy modułów”, których nie sprawdzał jeszcze żaden raport. Wzięte w kolejności z CLAUDE.md: 🔀 MESHY API v2 (punkt nowy, dopisany 2026-12-03), potem pierwsze siedem punktów po „📚 Jadziunia w Game Studio” (pominięta już sprawdzona „📖 Żywa Księga”). Wszystko sprawdzone tylko czytaniem kodu, bez uruchamiania testów. Kluczowe dowody (`Glowny.js:88`, `:245-248`, `:293`; `ArgoBob.js:43`, `:214`; `RaportDnia.js:93`) Klaudiusz sprawdził jeszcze raz w kodzie.

## 🔀 MESHY API v2
- [opis] Furtka `OTAKOS_MESHY_URL=…/openapi/v1` działa w `ChmuraBryl.js` i `Merch.js`, ale nie w `moduly/ted/RaportDnia.js`. Tam adres salda jest wpisany na sztywno jako v2 i zmiennej nikt nie czyta. Po powrocie na v1 raport TeDa dalej pyta v2 — `moduly/ted/RaportDnia.js:93` `f('https://api.meshy.ai/openapi/v2/balance', …)`.

## 🛁 SPA Kodeksa
- No drift detected.

## 🧭 Reżyser Gry zna moce Katedry
- No drift detected.

## 🎲 Pionek
- No drift detected.

## 🌐 Wix MCP dla Głównego
- [błąd kodu] Wix MCP jest w kodzie wyłączony na stałe, a CLAUDE.md opisuje go jako działający po włączeniu. `serweryMcp()` nigdy nie dodaje serwera `wix` — `services/Glowny.js:88` `// Martwy/zawieszający Wix MCP został odcięty`. Martwy jest więc też `cfg.wixMcp` w moście (`wiesio-bridge.js:5828-5831`, czyta `wix-mcp.json` / `OTAKOS_WIX_MCP`), bo nikt go nie wywołuje.
- [błąd kodu] `argumenty()` zawsze dokleja `--disallowedTools mcp__wix__*` i wycina z pozwoleń wszystko z przedrostkiem `mcp__wix__`. To samo robi `tura()`. Ścieżka „każde narzędzie = prośba ✓ → wznowienie” jest przez to nieosiągalna — `services/Glowny.js:245-248`, `:293`.
- [błąd kodu] `tests/wix-mcp.test.mjs:11-21` oczekuje `serweryMcp().wix.command === 'cmd'`, wpisu `mcpServers.wix` w `--mcp-config` i bloku „WIX (MCP…” w dopisku. Dopisek zależy od `serweryMcp()[SERWER_WIX]`, które zawsze jest puste (`services/Glowny.js:238`). Z obecnym kodem ten test powinien paść. Wniosek z czytania kodu — testu nie uruchamiano.

## 👑 Główny
- No drift detected.

## ⚗️ Argo BoB — węzeł Gemini
- [opis] Operator nazywa się teraz w kodzie „Neon BoB”: w kotwicy tożsamości, UI, Mapie AGI i teście. CLAUDE.md mówi „Argo BoB” — `services/argo/tozsamosc.md:3`, `components/special/GlownyCzat.tsx:25` `imie: 'Neon BoB'`, `lib/agi.local.ts:58`, `tests/argo-bob.test.mjs:86-89`. Te zmiany nie są jeszcze w commicie.
- [opis] Model wybiera się w innej kolejności niż w opisie. Kod: `OTAKOS_ARGO_MODEL` → `DOMYSLNY_MODEL = 'gemini-4-neon'`, jeśli konto go ma → dopiero potem pierwszy model z konta. CLAUDE.md pomija krok `gemini-4-neon` — `services/ArgoBob.js:43`, `:203-215`.
- [opis] Doszło trzecie repo `teo` (strona teo.center, `../teo-center`). Model je czyta i odpala w nim `tsc`/`build`. CLAUDE.md wymienia tylko `katedra` i `tgs` — `wiesio-bridge.js:5876`, `services/ArgoBob.js:59-61` (enum `['katedra','tgs','teo']`).

## 💹 TeD — PRYWATNY moduł
- Fakt: `moduly/ted/` istnieje i jest w `.gitignore:117`.
- No drift detected.
