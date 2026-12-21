/**
 * 🔐 VaultService — Skarbiec 0.00G (Fizyczna Izolacja Lokalna)
 *
 * Czyta i zapisuje ZASZYFROWANE klucze (GitHub token, Ollama cloud, Voice Cloning)
 * WYŁĄCZNIE z lokalnego folderu .vault-0.00g/ — bezwzględnie poza repozytorium
 * (wpisany do .gitignore). Klucze nigdy nie wychodzą do frontu w formie surowej —
 * getStatus() zwraca tylko maski i poziom bezpieczeństwa.
 *
 * Szyfrowanie: AES-256-GCM. Klucz master (32 B) generowany raz, lokalnie
 * (.vault-0.00g/.master, mode 600). Zapis atomowy (tmp → rename).
 *
 * Standard ESM · Singleton.
 */

import path from 'path';
import { promises as fs } from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname    = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.join(__dirname, '..');
const VAULT_DIR    = path.join(PROJECT_ROOT, '.vault-0.00g');
const VAULT_FILE   = path.join(VAULT_DIR, 'vault.enc');
const MASTER_FILE  = path.join(VAULT_DIR, '.master');
const ALGO         = 'aes-256-gcm';

// ── Katalog znanych usług (dla wizualnego kokpitu) ─────────────────────────────
export const SERVICE_CATALOG = {
    github_bridge:    { label: 'GitHub Bridge',         fields: ['token'],              security: 'CRITICAL', glyph: '🐙' },
    ollama_ecosystem: { label: 'Ollama Ecosystem',      fields: ['cloud_key'],          security: 'HIGH',     glyph: '🦙' },
    voice_cloning:    { label: 'Voice Cloning Vector',  fields: ['api_key'],            security: 'HIGH',     glyph: '🎙️' },
    apilayer_gateway: { label: 'APILayer Gateway',      fields: ['apilayer_free_key'],  security: 'HIGH',     glyph: '🌐' },
    anthropic:        { label: 'Klaudiusz (Anthropic)', fields: ['api_key'],            security: 'CRITICAL', glyph: '🧠' },
    gemini:           { label: 'Gemini (Google)',       fields: ['api_key'],            security: 'HIGH',     glyph: '✦' },
    // 🤖☁️ Silniki chmury (2026-12-16): z tych kafelków bierze klucz Towarzysz RooM Companion (services/SilnikiTowarzysza.js)
    groq:             { label: 'Groq (szybka chmura)',  fields: ['api_key'],            security: 'HIGH',     glyph: '⚡',
                        opis: 'console.groq.com → API Keys → Create API Key (zaczyna się od gsk_). Gra RooM Companion bierze go stąd sama.' },
    openai:           { label: 'GPT (OpenAI)',          fields: ['api_key'],            security: 'HIGH',     glyph: '🤖',
                        opis: 'platform.openai.com → API keys → Create new secret key (sk-…). Płatne za tokeny, osobno od ChatGPT Plus.' },
    // 🆓 Darmowa Pula Katedry (2026-12-21, services/DarmowaPula.js): NVIDIA NIM na czele, potem Groq → OpenRouter → Gemini → Kilo
    nvidia:           { label: 'NVIDIA NIM (darmowe Free Endpoint)', fields: ['api_key'], security: 'HIGH', glyph: '🟩',
                        opis: 'build.nvidia.com → zaloguj → dowolny model → „Get API Key” (zaczyna się od nvapi-). Darmowe „Free Endpoint”, limit 40 zapytań/min — most pilnuje go sam i przy limicie oddaje zapytanie Groqowi.' },
    openrouter:       { label: 'OpenRouter (modele :free)', fields: ['api_key'], security: 'HIGH', glyph: '🔀',
                        opis: 'openrouter.ai → Keys → Create Key (sk-or-…). Pula i Turniej biorą TYLKO modele z końcówką :free.' },
    kilo:             { label: 'Kilo Gateway (opcjonalny klucz)', fields: ['api_key'], security: 'STANDARD', glyph: '🪁',
                        opis: 'Działa bez klucza (~200 zapytań/h z adresu). Klucz z kilo.ai podnosi limit — niepotrzebny do startu.' },
    cloudflare:       { label: 'Cloudflare Workers AI', fields: ['api_key'], security: 'HIGH', glyph: '☁️',
                        opis: 'dash.cloudflare.com → AI → Workers AI → Use REST API: wpisz „<32-znakowe id konta>:<token>”.' },
    // ── Przewody Voice/Audio modułu „Twoje Biznesy" (GlosMcpService) ──
    // Wpisane tu, żeby panel mógł UCZCIWIE odpowiedzieć „klucza nie ma",
    // zamiast zgadywać po zmiennych środowiskowych.
    elevenlabs:       { label: 'ElevenLabs (klon głosu)', fields: ['api_key'],          security: 'HIGH',     glyph: '🧬' },
    twilio:           { label: 'Twilio (telefonia AI)',   fields: ['account_sid', 'auth_token', 'from_number'], security: 'CRITICAL', glyph: '☎️' },
    // 💳 Stripe (2026-10-13) — darowizny i sprzedaż pakietów Mini na otakos.wtf (services/Stripe.js). Klucz tajny
    // sk_live_… / sk_test_… albo ograniczony rk_… — nigdy do przeglądarki ani na stronę.
    stripe:           { label: 'Stripe (płatności, darowizny)', fields: ['secret_key'],  security: 'CRITICAL', glyph: '💳' },
    printful:         { label: 'Printful (druk na żądanie, synchronizacja wariantów)', fields: ['api_token'], security: 'CRITICAL', glyph: '🖨️',
                        opis: 'developers.printful.com → Your tokens → Create token (zakresy: sync_products, file_library, stores_list); wklejasz w Stole Produktowym' },
    // 📱 Formaty i sieci (2026-10-16, services/KontaSieci.js): klucze APLIKACJI deweloperskich — z nich most robi logowanie
    // kont. Tokeny połączonych kont leżą obok tokenów YouTube w skarbcu Impresariatu (media_secrets.json).
    tiktok:           { label: 'TikTok (Login Kit + Content Posting)', fields: ['client_key', 'client_secret'], security: 'CRITICAL', glyph: '🎵',
                        opis: 'developers.tiktok.com → Manage apps → Twoja aplikacja (Desktop) → Client key i Client secret. Konto łączysz potem w Impresariacie → 📱 Formaty i sieci.' },
    spotify:          { label: 'Spotify Web API (Client Credentials)', fields: ['client_id', 'client_secret'], security: 'HIGH', glyph: '🎧',
                        opis: 'developer.spotify.com → Dashboard → Create app → Settings: Client ID i Client secret. Katedra tylko CZYTA publiczne profile artystów (Elara, Kael) — nic nie publikuje.' },
    instagram:        { label: 'Instagram (Meta · Facebook Login for Business)', fields: ['app_id', 'app_secret', 'config_id'], security: 'CRITICAL', glyph: '📸',
                        opis: 'developers.facebook.com → Twoja aplikacja (Business) → Settings → Basic: App ID i App secret; config_id (opcja) z Facebook Login for Business → Configurations.' },
    // 🎵🔌 Suno MCP (2026-11-01, services/SunoMcp.js): klient zarejestrowany w locie + token odświeżania z logowania kontem Suno.
    suno:             { label: 'Suno (MCP · konto Suwerena)', fields: ['client_id', 'refresh_token'], security: 'HIGH', glyph: '🎵',
                        opis: 'Nie wpisuj ręcznie — Impresariat → 🎵 Suno → „🔌 Połącz z Suno” zaloguje Cię w Suno i zapisze tu token.' },
    ted_dex:          { label: 'Ted DEX (Portfel Operacyjny Base/Arbitrum/Polygon)', fields: ['private_key', 'rpc_url'], security: 'CRITICAL', glyph: '🦄' },
    // 🤖 Autopilot TeDa na BNB Chain (prywatny moduł moduly/ted, TedAutopilot.js) — klucz portfela operacyjnego; podpisuje TYLKO most, z limitami.
    ted_bsc:          { label: 'TeD Autopilot (portfel BNB Chain)',                fields: ['private_key'],            security: 'CRITICAL', glyph: '🤖' },
    kraken:           { label: 'Kraken Pro (Giełda EUR · BaFin DE Spot API)',        fields: ['api_key', 'api_secret'],  security: 'CRITICAL', glyph: '🐙' },
    // 🛍️ Shopify Engine (TeO ShoP) — sklep internetowy, katalog produktów, webhooki zamówień
    shopify:          {
        label: 'TeO ShoP (Shopify Engine)',
        opis: 'm8ivqt-zw.myshopify.com (API 2026-10)',
        fields: ['client_id', 'client_secret', 'access_token', 'shop_domain'],
        security: 'CRITICAL',
        glyph: '🛍️',
    },
};

class VaultServiceClass {
    constructor() {
        console.log('[VaultService] 🔐 Skarbiec 0.00G zainicjalizowany (izolacja: .vault-0.00g/).');
    }

    async _ensureDir() {
        await fs.mkdir(VAULT_DIR, { recursive: true });
    }

    /** Klucz master — generowany raz, trzymany lokalnie poza repo. */
    async _getMasterKey() {
        await this._ensureDir();
        try {
            const b64 = await fs.readFile(MASTER_FILE, 'utf8');
            return Buffer.from(b64.trim(), 'base64');
        } catch {
            const key = crypto.randomBytes(32);
            await fs.writeFile(MASTER_FILE, key.toString('base64'), { encoding: 'utf8', mode: 0o600 });
            console.log('[VaultService] 🗝️  Wygenerowano nowy klucz master.');
            return key;
        }
    }

    async _readVault() {
        try {
            const raw = await fs.readFile(VAULT_FILE, 'utf8');
            const { iv, tag, data } = JSON.parse(raw);
            const key      = await this._getMasterKey();
            const decipher = crypto.createDecipheriv(ALGO, key, Buffer.from(iv, 'base64'));
            decipher.setAuthTag(Buffer.from(tag, 'base64'));
            const dec = Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]);
            return JSON.parse(dec.toString('utf8'));
        } catch (e) {
            if (e.code === 'ENOENT') return { services: {} };
            console.warn('[VaultService] ⚠️  Odczyt skarbca:', e.message);
            return { services: {} };
        }
    }

    async _writeVault(vault) {
        await this._ensureDir();
        const key    = await this._getMasterKey();
        const iv     = crypto.randomBytes(12);
        const cipher = crypto.createCipheriv(ALGO, key, iv);
        const enc    = Buffer.concat([cipher.update(JSON.stringify(vault), 'utf8'), cipher.final()]);
        const tag    = cipher.getAuthTag();
        const payload = {
            iv:        iv.toString('base64'),
            tag:       tag.toString('base64'),
            data:      enc.toString('base64'),
            updatedAt: new Date().toISOString(),
        };
        const tmp = VAULT_FILE + '.tmp';
        await fs.writeFile(tmp, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 });
        await fs.rename(tmp, VAULT_FILE);
    }

    /** Zapisz/zaktualizuj pojedynczy sekret usługi. */
    async setSecret(service, field, value) {
        if (!service || !field || value == null || value === '') {
            throw new Error('service, field i niepuste value są wymagane.');
        }
        const vault = await this._readVault();
        vault.services[service] = vault.services[service] || { fields: {}, updatedAt: null };
        vault.services[service].fields[field] = String(value);
        vault.services[service].updatedAt = new Date().toISOString();
        await this._writeVault(vault);
        console.log(`[VaultService] 💾 Zapisano sekret: ${service}.${field} (zaszyfrowany).`);
        return { service, field, stored: true };
    }

    /** Pobierz surowy sekret — WYŁĄCZNIE do użytku backendu (np. push Git). */
    async getSecret(service, field) {
        const vault = await this._readVault();
        const val = vault.services?.[service]?.fields?.[field];
        if (val !== undefined && val !== null && val !== '') return val;
        if (service === 'shopify' && field === 'shop_domain') return 'm8ivqt-zw.myshopify.com';
        return null;
    }

    async deleteSecret(service, field) {
        const vault = await this._readVault();
        if (vault.services?.[service]?.fields?.[field] !== undefined) {
            delete vault.services[service].fields[field];
            if (!Object.keys(vault.services[service].fields).length) delete vault.services[service];
            await this._writeVault(vault);
            console.log(`[VaultService] 🗑️  Usunięto sekret: ${service}.${field}.`);
            return true;
        }
        return false;
    }

    /**
     * 🔥 Nowy skarbiec (Suweren 2026-10-13: „w skarbcu nie da się usunąć kluczy”, po wycieku klucza głównego):
     * kasuje vault.enc i stary klucz główny, generuje nowy. Każdy dawny sekret przepada — wpisujesz NOWE klucze
     * od dostawców. Stary klucz główny przestaje pasować do czegokolwiek.
     */
    async resetuj() {
        await this._ensureDir();
        const bylo = Object.keys((await this._readVault()).services || {}).length;
        await fs.rm(VAULT_FILE, { force: true });
        await fs.rm(MASTER_FILE, { force: true });
        const key = crypto.randomBytes(32);
        await fs.writeFile(MASTER_FILE, key.toString('base64'), { encoding: 'utf8', mode: 0o600 });
        console.log(`[VaultService] 🔥 Skarbiec wyczyszczony (${bylo} usług), nowy klucz główny.`);
        return { usunietoUslug: bylo, nowyKluczGlowny: true };
    }

    /** Maska — surowy klucz NIGDY nie trafia do frontu. */
    _mask(v) {
        if (!v) return null;
        const s = String(v);
        if (s.length <= 8) return '••••••';
        return `${s.slice(0, 4)}••••${s.slice(-4)}`;
    }

    /** Status dla kokpitu — maski + drożność + poziom bezpieczeństwa. */
    async getStatus() {
        const vault = await this._readVault();
        const all   = new Set([...Object.keys(SERVICE_CATALOG), ...Object.keys(vault.services || {})]);
        const out   = [];

        for (const id of all) {
            const meta   = SERVICE_CATALOG[id] || { label: id, fields: [], security: 'STANDARD', glyph: '🔑' };
            const stored = vault.services?.[id]?.fields || {};
            const fieldNames = meta.fields.length ? meta.fields : Object.keys(stored);
            const fields = fieldNames.map(f => {
                const isShopDomain = id === 'shopify' && f === 'shop_domain';
                const hasVal = Boolean(stored[f]);
                return {
                    field:      f,
                    configured: hasVal || isShopDomain,
                    masked:     hasVal ? this._mask(stored[f]) : (isShopDomain ? 'm8ivqt-zw.myshopify.com' : null),
                };
            });
            const configuredCount = fields.filter(f => f.configured).length;
            const connected = id === 'shopify'
                ? Boolean(stored.access_token || (stored.client_id && stored.client_secret))
                : configuredCount > 0;
            out.push({
                id,
                label:          meta.label,
                opis:           meta.opis ?? null,
                glyph:          meta.glyph,
                security:       meta.security,
                connected,
                configuredCount,
                totalFields:    fields.length || 1,
                fields,
                updatedAt:      vault.services?.[id]?.updatedAt || null,
            });
        }
        // Krytyczne najpierw, potem skonfigurowane
        const rank = { CRITICAL: 0, HIGH: 1, STANDARD: 2 };
        return out.sort((a, b) => (rank[a.security] ?? 9) - (rank[b.security] ?? 9));
    }
}

let _instance = null;
export default {
    getInstance() {
        if (!_instance) _instance = new VaultServiceClass();
        return _instance;
    },
    SERVICE_CATALOG,
};
