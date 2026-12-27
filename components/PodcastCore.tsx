import React, { useEffect, useRef, useState, useCallback } from 'react';
import { KoomService } from '../src/services/KoomService';
import { getBridgeBase } from '../lib/bridgeService';
import PanelPodlaczen from './special/PanelPodlaczen';
import { nastepny as orbNastepny, przeterminowany as orbPrzeterminowany, OPISY as ORB_OPISY, STANY as ORB_STANY, HASLO_DOMYSLNE, czyHaslo, bezHasla } from '../services/OrbStan.js';

// ═══════════════════════════════════════════════════════════════════════════════
//  TYPY
// ═══════════════════════════════════════════════════════════════════════════════

/** Układ kompozycji na kanwie programowej (to, co realnie leci w świat). */
export type LayoutMode = 'PROGRAM' | 'QUAD' | 'PIP';

/** Źródło inteligencji AI Orba. LOCAL = zero tokenów chmury, praca offline. */
export type BrainMode = 'CLOUD' | 'LOCAL';

/** Persona Orba — pod tą flagą wniosek ląduje w Księdze Odbioru. */
export type OrbPersona = 'ISKRA' | 'ECHO';

/** Cztery gniazda kamer Katedry — sprzęt Suwerena. */
export type CamId = 'CAM_1_SONY_4K' | 'CAM_2_PHONE_A' | 'CAM_3_PHONE_B' | 'CAM_4_WEBBY';

/** Co aktualnie idzie na wizję (program). Orb to pełnoprawne „ujęcie". */
export type ProgramSource = CamId | 'ORB';

/** Reżyser: AUTO = cięcie po głosie, MANUAL = Suweren klika sam. */
export type DirectorMode = 'AUTO' | 'MANUAL';

/** Jeden kanał nadawania. `kluczMaska` — bo klucz NIGDY nie wraca z Mostu jawnie. */
export interface KanalNadawania {
    id: string;
    nazwa: string;
    url: string;
    wlaczony: boolean;
    kluczMaska: string;
    gotowy: boolean;
}

export interface PresetRtmp { id: string; nazwa: string; url: string }

const BRAIN_KEY = 'teo_podcast_brain';
/** Hasło wywoławcze Gościa ORBA — Suweren może je zmienić w panelu. */
const HASLO_ORBA_KEY = 'teo_podcast_haslo_orba';
/**
 * Okno nasłuchu. 5 s: krótsze tnie zdanie w pół, dłuższe każe dłużej czekać.
 *
 * ⚠️ ZMIERZONE 2026-12-02 na tej maszynie (CPU, model `small`): transkrypcja
 * ~4-sekundowej próbki trwała **10–11 s**, nie 3 s jak mówił stary komentarz
 * trasy. Czyli od wypowiedzenia hasła do odpowiedzi mija ~15 s, a nasłuch
 * mieli procesor bez przerwy. Dlatego jest DOMYŚLNIE WYŁĄCZONY, a pewną
 * drogą jest „🎙️ MÓW DO ORBA" (naciśnij → mów → naciśnij).
 */
const OKNO_NASLUCHU_MS = 5000;
const VOICE_KEY = 'teo_podcast_voice';
const LOCAL_MODEL_KEY = 'otakos_active_model';   // wspólny z resztą Katedry
const CLOUD_MODEL = 'gemini-4-neon';   // 2.5 wycofane; neon = szybki i tani (mail Google 2026-12-02)

/** Domyślny profil głosu — gdy nie ma klonu, Orb mówi „Sonikiem", nie ciszą. */
const SONIC_VOICE_ID = 'SONIC';

/**
 * Profile głosowe syntezatora przeglądarki (zero VRAM, zero chmury).
 * Gdy wybrany głos nie istnieje fizycznie (brak klonu / silnik offline),
 * system bezszelestnie wraca do SONIC — nigdy do ciszy, nigdy do crasha.
 */
const BROWSER_VOICE_PROFILES: Record<string, { label: string; pitch: number; rate: number }> = {
  [SONIC_VOICE_ID]: { label: 'SONIC — głęboki, stabilny', pitch: 0.9,  rate: 0.98 },
  ISKRA:            { label: 'ISKRA — wysoki, żywy',      pitch: 1.22, rate: 1.08 },
  ECHO:             { label: 'ECHO — niski, spokojny',    pitch: 0.72, rate: 0.9  },
};

/** mm:ss dla licznika nagrania. */
const fmtClock = (s: number): string =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export const CAM_SLOTS: ReadonlyArray<{ id: CamId; label: string; tag: string }> = [
  { id: 'CAM_1_SONY_4K', label: 'SONY 4K',    tag: 'CAM 1' },
  { id: 'CAM_2_PHONE_A', label: 'TELEFON A',  tag: 'CAM 2' },
  { id: 'CAM_3_PHONE_B', label: 'TELEFON B',  tag: 'CAM 3' },
  { id: 'CAM_4_WEBBY',   label: 'WEBBY / JA', tag: 'CAM 4' },
];

const CAM_IDS: CamId[] = CAM_SLOTS.map((s) => s.id);

/** Reżyser nie tnie częściej — inaczej obraz miga przy każdym „yhym". */
const MIN_SHOT_MS = 2500;
/** Poniżej tego poziomu (0-255, średnia widma) uznajemy, że źródło milczy. */
const SPEAK_THRESHOLD = 24;
/** Puls reżysera — dziesięć spojrzeń na scenę w ciągu dwóch sekund. */
const DIRECTOR_TICK_MS = 200;

/** Mapa „po jednej wartości na gniazdo" — używana do refów i stanów kamer. */
function camMap<T>(value: T): Record<CamId, T> {
  return {
    CAM_1_SONY_4K: value,
    CAM_2_PHONE_A: value,
    CAM_3_PHONE_B: value,
    CAM_4_WEBBY: value,
  };
}

/**
 * Adres kanału WebSocket na Moście Wiesia. Jedzie tym samym torem co reszta
 * Katedry — więc działa i lokalnie (`ws://127.0.0.1:3001`), i przez Kwantowy
 * Tunel z telefonu (`wss://...trycloudflare.com`).
 */
const bridgeWs = (path: string): string => `${getBridgeBase().replace(/^http/i, 'ws')}${path}`;

/**
 * 🎚️ SONIC — domyślny profil głosu Katedry.
 * Głęboki, stabilny, magnetyczny: pierś podbita, ostrość ścięta, dynamika spięta
 * kompresorem, żeby ton nie skakał. Wartości wyłuskane na zewnątrz — to jest
 * pokrętło do strojenia, nie magiczne liczby zakopane w kodzie.
 */
export const SONIC_VOICE_PROFILE = {
  chest:      { frequency: 140,  gain: 4.5 },                 // lowshelf — głębia, „pierś"
  body:       { frequency: 320,  gain: 2.0, Q: 0.8 },         // peaking — magnetyzm, ciało tonu
  presence:   { frequency: 2600, gain: 1.5, Q: 0.9 },         // peaking — zrozumiałość spółgłosek
  warmth:     { frequency: 7200, Q: 0.7 },                    // lowpass — ocieplenie, ścięcie szkła
  stability:  { threshold: -24, knee: 24, ratio: 3.2, attack: 0.006, release: 0.22 },
  makeupGain: 1.15,
} as const;

/**
 * Buduje łańcuch Web Audio nadający sygnałowi profil Sonica.
 * Zwraca węzeł wyjściowy — podłącz go do analizatora i/lub głośników.
 */
export const createSonicChain = (ctx: BaseAudioContext, source: AudioNode): GainNode => {
  const P = SONIC_VOICE_PROFILE;

  const chest = ctx.createBiquadFilter();
  chest.type = 'lowshelf';
  chest.frequency.value = P.chest.frequency;
  chest.gain.value = P.chest.gain;

  const body = ctx.createBiquadFilter();
  body.type = 'peaking';
  body.frequency.value = P.body.frequency;
  body.Q.value = P.body.Q;
  body.gain.value = P.body.gain;

  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = P.presence.frequency;
  presence.Q.value = P.presence.Q;
  presence.gain.value = P.presence.gain;

  const warmth = ctx.createBiquadFilter();
  warmth.type = 'lowpass';
  warmth.frequency.value = P.warmth.frequency;
  warmth.Q.value = P.warmth.Q;

  const stability = ctx.createDynamicsCompressor();
  stability.threshold.value = P.stability.threshold;
  stability.knee.value      = P.stability.knee;
  stability.ratio.value     = P.stability.ratio;
  stability.attack.value    = P.stability.attack;
  stability.release.value   = P.stability.release;

  const out = ctx.createGain();
  out.gain.value = P.makeupGain;

  source.connect(chest).connect(body).connect(presence).connect(warmth).connect(stability).connect(out);
  return out;
};

/** Blob → data URI (base64). Tak próbka głosu jedzie do Mostu. */
const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Nie udało się odczytać nagrania.'));
    reader.readAsDataURL(blob);
  });

/** Najlepszy dostępny kontener webm — VP8 jest najbezpieczniejszy dla ffmpeg. */
const pickMimeType = (): string => {
  const candidates = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'];
  for (const c of candidates) {
    try { if (MediaRecorder.isTypeSupported(c)) return c; } catch { /* stara przeglądarka */ }
  }
  return 'video/webm';
};

export interface PodcastCoreProps {
  /** Nadpisanie adresu relaya RTMP. Puste = kanał Mostu (`/api/rtmp-relay`). */
  wsUrl?: string;
  /** Nadpisanie adresu recordera. Puste = kanał Mostu (`/api/recorder`). */
  recorderUrl?: string;
  onStreamStateChange?: (isBroadcasting: boolean) => void;
  /** Zewnętrzny gość (WebRTC) — ląduje w gnieździe CAM 2, jeśli jest wolne. */
  guestStream?: MediaStream | null;
  audioStreamSource?: MediaStream | AudioNode | null;
  /** Wywoływane, gdy wypowiedź Orba trafi do Księgi Odbioru jako zadanie NEW. */
  onPlanInjected?: (texts: string[]) => void;
}

export const PodcastCore: React.FC<PodcastCoreProps> = ({
  wsUrl,
  recorderUrl,
  onStreamStateChange,
  guestStream = null,
  audioStreamSource = null,
  onPlanInjected,
}) => {
  // ─── Stan sceny ─────────────────────────────────────────────────────────────
  const [layout, setLayout] = useState<LayoutMode>('PROGRAM');
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(false);

  // ─── Reżyser ────────────────────────────────────────────────────────────────
  const [directorMode, setDirectorMode] = useState<DirectorMode>('AUTO');
  const [program, setProgram] = useState<ProgramSource>('CAM_4_WEBBY');
  const [camActive, setCamActive] = useState<Record<CamId, boolean>>(camMap(false));
  const [camDevice, setCamDevice] = useState<Record<CamId, string>>(camMap(''));
  const [micSlot, setMicSlot] = useState<CamId>('CAM_4_WEBBY');
  /**
   * 🎤 MIKROFON NA ANTENIE — osobne urządzenie, nie dodatek do kamery.
   *
   * Dotąd dźwięk przychodził DOCZEPIONY do kamery (`getUserMedia({video, audio:true})`),
   * więc Rode Wireless, interfejs audio czy jakikolwiek mikrofon BEZ kamery był
   * dla studia niewidzialny (Suweren 2026-11-28: „podłączyłem specjalny mikrofon…
   * on w tamtym miejscu będzie zbierał szum komputera").
   * Pusty napis = zostaw po staremu, czyli dźwięk z gniazda kamery.
   */
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [micDevice, setMicDevice] = useState<string>('');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [levels, setLevels] = useState<Record<string, number>>({});

  // ─── Studio (relay + recorder) ──────────────────────────────────────────────
  const [relayMsg, setRelayMsg] = useState('');
  const [recMsg, setRecMsg] = useState('');
  const [episodeTitle, setEpisodeTitle] = useState('');
  const [wantMp4, setWantMp4] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [studio, setStudio] = useState<{ ffmpeg: boolean; rtmpConfigured: boolean; rtmpKeyMasked: string; recordingsDir: string }>({
    ffmpeg: false, rtmpConfigured: false, rtmpKeyMasked: '', recordingsDir: '',
  });

  // ─── 📡 Multistream ─ kanały nadawania ───────────────────────────────
  const [kanaly, setKanaly] = useState<KanalNadawania[]>([]);
  const [presety, setPresety] = useState<PresetRtmp[]>([]);
  const [maxKanalow, setMaxKanalow] = useState(6);
  const [nowyKanal, setNowyKanal] = useState<{ nazwa: string; url: string; klucz: string }>({ nazwa: '', url: '', klucz: '' });
  /** Kanał, do którego Suweren właśnie wkleja nowy klucz (maski nie da się edytować). */
  const [kluczKanalu, setKluczKanalu] = useState<{ id: string; klucz: string } | null>(null);

  // ─── 🎛️ Pilot ─ sterowanie z telefonu ─────────────────────────────
  const [pilotPodlaczony, setPilotPodlaczony] = useState(false);
  const [pilotOstatnie, setPilotOstatnie] = useState('');

  // ─── Mózg Orba ──────────────────────────────────────────────────────────────
  const [brain, setBrain] = useState<BrainMode>(() => {
    try { return (localStorage.getItem(BRAIN_KEY) as BrainMode) || 'LOCAL'; } catch { return 'LOCAL'; }
  });
  const [persona, setPersona] = useState<OrbPersona>('ECHO');
  const [orbPrompt, setOrbPrompt] = useState('');
  const [orbAnswer, setOrbAnswer] = useState('');
  const [orbBusy, setOrbBusy] = useState(false);
  const [injectedCount, setInjectedCount] = useState(0);
  const [sonicOn, setSonicOn] = useState(true);

  // ─── Klonowanie głosu ───────────────────────────────────────────────────────
  const [voiceId, setVoiceId] = useState<string>(() => {
    try { return localStorage.getItem(VOICE_KEY) || SONIC_VOICE_ID; } catch { return SONIC_VOICE_ID; }
  });
  const [voiceEngine, setVoiceEngine] = useState<{ available: boolean; voices: string[] }>({ available: false, voices: [] });
  const [sampling, setSampling] = useState(false);
  const [sampleProgress, setSampleProgress] = useState(0);
  const [voiceMsg, setVoiceMsg] = useState('');
  const [orbVoiceOn, setOrbVoiceOn] = useState(true);

  /**
   * 🔮 JEDNA PRAWDA O TYM, CO ROBI ORB (services/OrbStan.js).
   *
   * Dotąd mówiły o tym trzy rzeczy naraz — `orbBusy`, `orbSpeakingRef` i to,
   * co akurat było na kanwie. Gdy most zamilkł w połowie strumienia, ORB
   * zostawał „zajęty" do przeładowania karty. Teraz jest jeden stan,
   * jego znacznik czasu i watchdog, który po limicie sprowadza go do `idle`.
   */
  const [orbStan, setOrbStan] = useState<string>('idle');
  const orbStanRef = useRef<string>('idle');
  const orbStanOdRef = useRef<number>(Date.now());
  /** Pauza: ORB nie przyjmuje pytań (ani z Huba, ani z telefonu). */
  const [orbPauza, setOrbPauza] = useState(false);
  const orbPauzaRef = useRef(false);
  /** Przerwanie odpowiedzi w locie — `Stop` musi działać NATYCHMIAST. */
  const orbAbortRef = useRef<AbortController | null>(null);
  const [orbPamiec, setOrbPamiec] = useState<{ wymian: number; faktow: number }>({ wymian: 0, faktow: 0 });

  useEffect(() => { try { localStorage.setItem(BRAIN_KEY, brain); } catch { /* noop */ } }, [brain]);
  useEffect(() => { try { localStorage.setItem(VOICE_KEY, voiceId); } catch { /* noop */ } }, [voiceId]);
  useEffect(() => { episodeTitleRef.current = episodeTitle; }, [episodeTitle]);
  useEffect(() => { wantMp4Ref.current = wantMp4; }, [wantMp4]);

  // ─── Refy: obraz ────────────────────────────────────────────────────────────
  const camVideoRefs      = useRef<Record<CamId, HTMLVideoElement | null>>(camMap<HTMLVideoElement | null>(null));
  const camStreamsRef     = useRef<Record<CamId, MediaStream | null>>(camMap<MediaStream | null>(null));
  const camExternalRef    = useRef<Record<CamId, boolean>>(camMap(false)); // stream cudzy — nie gasimy jego ścieżek
  const orbCanvasRef      = useRef<HTMLCanvasElement | null>(null);
  const compositeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // ─── Refy: dźwięk ───────────────────────────────────────────────────────────
  const audioCtxRef       = useRef<AudioContext | null>(null);
  const mixDestRef        = useRef<MediaStreamAudioDestinationNode | null>(null); // magistrala transmisji
  const camSourceRef      = useRef<Record<CamId, MediaStreamAudioSourceNode | null>>(camMap<MediaStreamAudioSourceNode | null>(null));
  const camAnalyserRef    = useRef<Record<CamId, AnalyserNode | null>>(camMap<AnalyserNode | null>(null));
  const orbAnalyserRef    = useRef<AnalyserNode | null>(null);
  const orbSpeakingRef    = useRef(false);

  // ─── Refy: transport ────────────────────────────────────────────────────────
  const relayWsRef        = useRef<WebSocket | null>(null);
  const relayRecorderRef  = useRef<MediaRecorder | null>(null);
  const fileWsRef         = useRef<WebSocket | null>(null);
  const fileRecorderRef   = useRef<MediaRecorder | null>(null);
  const recStartRef       = useRef(0); // znacznik startu nagrania — licznik REC na belce i kanwie
  // Lustra pol formularza nagrania. Pilot z telefonu podaje tytuł I OD RAZU woła
  // `startRecording` — `setState` nie zdążyłoby dojść i plik dostałby STARY tytuł.
  const episodeTitleRef   = useRef('');
  const wantMp4Ref        = useRef(false);

  // ─── Refy: waveform próbki głosu ────────────────────────────────────────────
  const sampleCanvasRef   = useRef<HTMLCanvasElement | null>(null);
  const sampleAnimRef     = useRef<number | null>(null);

  // ─── Refy: pętle i lustra stanu (pętle rAF nie widzą świeżego state) ────────
  const animFrameRef      = useRef<number | null>(null);
  const compositeAnimRef  = useRef<number | null>(null);
  const levelsRef         = useRef<Record<string, number>>({});
  const programRef        = useRef<ProgramSource>('CAM_4_WEBBY');
  const layoutRef         = useRef<LayoutMode>('PROGRAM');
  const directorRef       = useRef<DirectorMode>('AUTO');
  const camActiveRef      = useRef<Record<CamId, boolean>>(camMap(false));
  const micSlotRef        = useRef<CamId>('CAM_4_WEBBY');
  const micStreamRef      = useRef<MediaStream | null>(null);
  const micSourceRef      = useRef<MediaStreamAudioSourceNode | null>(null);
  const liveRef           = useRef(false);
  const recRef            = useRef(false);

  useEffect(() => { programRef.current = program; }, [program]);
  useEffect(() => { layoutRef.current = layout; }, [layout]);
  useEffect(() => { directorRef.current = directorMode; }, [directorMode]);
  useEffect(() => { liveRef.current = isBroadcasting; }, [isBroadcasting]);
  useEffect(() => { recRef.current = isRecording; }, [isRecording]);

  // ⏱️ Licznik czasu nagrania — tyka co pół sekundy, znika po stopie.
  useEffect(() => {
    if (!isRecording) { setRecSeconds(0); return; }
    const tick = () => setRecSeconds(recStartRef.current ? (Date.now() - recStartRef.current) / 1000 : 0);
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  // ═════════════════════════════════════════════════════════════════════════════
  //  DŹWIĘK — jeden kontekst, jedna magistrala
  // ═════════════════════════════════════════════════════════════════════════════

  /**
   * Kontekst audio + magistrala miksu. `mixDest` to dźwięk, który realnie leci
   * na transmisję i do pliku — bez niej YouTube dostawał nieme wideo.
   */
  const ensureAudio = useCallback((): AudioContext | null => {
    try {
      if (!audioCtxRef.current) {
        const AudioCtx = window.AudioContext
          || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();
      if (!mixDestRef.current) {
        mixDestRef.current = ctx.createMediaStreamDestination();
        // 🔇 Cichy zasilacz magistrali (zdiagnozowane eksperymentem 2026-07-25):
        // magistrala BEZ ŻADNEGO źródła oddaje ścieżkę, z której muxer
        // MediaRecordera nie dostaje ani jednej próbki → plik ma 0 bajtów.
        // Stałe źródło o wartości 0 to wieczna cisza, ale żywe próbki —
        // nagranie działa nawet zanim wepnie się pierwszy mikrofon.
        const keepAlive = ctx.createConstantSource();
        keepAlive.offset.value = 0;
        keepAlive.connect(mixDestRef.current);
        keepAlive.start();
      }
      return ctx;
    } catch (e) {
      console.warn('[PodcastCore] AudioContext niedostępny:', e);
      return null;
    }
  }, []);

  /**
   * Na magistralę transmisji wchodzi TYLKO jedno źródło mikrofonowe.
   * Reszta kamer ma analizatory (reżyser słyszy, kto mówi), ale nie dubluje dźwięku.
   * Mikrofon NIGDY nie idzie do `ctx.destination` — to byłoby sprzężenie.
   */
  const routeMic = useCallback(() => {
    const mix = mixDestRef.current;
    if (!mix) return;
    for (const id of CAM_IDS) {
      const src = camSourceRef.current[id];
      if (!src) continue;
      try { src.disconnect(mix); } catch { /* nie był podłączony */ }
    }
    try { micSourceRef.current?.disconnect(mix); } catch { /* nie był podłączony */ }

    // Osobny mikrofon WYGRYWA z dźwiękiem doczepionym do kamery. Nadal jedno
    // źródło na magistrali — dwa naraz to pogłos i sprzężenie, czego Suweren
    // słusznie się obawiał.
    const chosen = micSourceRef.current ?? camSourceRef.current[micSlotRef.current];
    if (chosen) {
      try { chosen.connect(mix); } catch { /* kontekst zamknięty */ }
    }
  }, []);

  useEffect(() => { micSlotRef.current = micSlot; routeMic(); }, [micSlot, routeMic]);

  /**
   * Otwiera wskazany mikrofon i stawia go na magistrali.
   *
   * ⚠️ Obróbka przeglądarki WYŁĄCZONA (echoCancellation / noiseSuppression /
   * autoGainControl): mikrofon podcastowy ma oddać to, co słyszy, a nie to, co
   * algorytm rozmowy wideo uzna za mowę. Poziom ustawia się na urządzeniu —
   * i trzeba go ustawić, bo automat już nie przykryje przesteru.
   */
  const otworzMikrofon = useCallback(async (deviceId: string) => {
    const mix = mixDestRef.current;
    if (micSourceRef.current && mix) { try { micSourceRef.current.disconnect(mix); } catch { /* noop */ } }
    micSourceRef.current = null;
    micStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    micStreamRef.current = null;

    if (!deviceId) { routeMic(); return; }   // „— z gniazda kamery —"

    const ctx = ensureAudio();
    if (!ctx) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: { exact: deviceId },
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      micStreamRef.current = stream;
      micSourceRef.current = ctx.createMediaStreamSource(stream);
      setIsMicMuted(false);
      routeMic();
      setRelayMsg('');
    } catch (e) {
      // Urządzenie zajęte albo odpięte — mówimy wprost i wracamy do gniazda kamery.
      setMicDevice('');
      setRelayMsg(`Mikrofon nie chciał się otworzyć: ${e instanceof Error ? e.message : String(e)}`);
      routeMic();
    }
  }, [ensureAudio, routeMic]);

  useEffect(() => { void otworzMikrofon(micDevice); }, [micDevice, otworzMikrofon]);

  // ═════════════════════════════════════════════════════════════════════════════
  //  KAMERY — cztery gniazda
  // ═════════════════════════════════════════════════════════════════════════════

  const refreshDevices = useCallback(async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setDevices(list.filter((d) => d.kind === 'videoinput'));
      setMicDevices(list.filter((d) => d.kind === 'audioinput'));
    } catch (e) {
      console.warn('[PodcastCore] Nie mogę wylistować kamer:', e);
    }
  }, []);

  /** Wpina gotowy strumień w gniazdo: obraz do <video>, dźwięk do analizatora. */
  const attachCamStream = useCallback((id: CamId, stream: MediaStream, external = false) => {
    camStreamsRef.current[id] = stream;
    camExternalRef.current[id] = external;

    const el = camVideoRefs.current[id];
    if (el) {
      el.srcObject = stream;
      void el.play().catch(() => { /* autoplay dogoni przy pierwszym kliknięciu */ });
    }

    if (stream.getAudioTracks().length) {
      const ctx = ensureAudio();
      if (ctx) {
        try {
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          analyser.smoothingTimeConstant = 0.6;
          src.connect(analyser);
          camSourceRef.current[id] = src;
          camAnalyserRef.current[id] = analyser;
          routeMic();
        } catch (e) {
          console.warn(`[PodcastCore] ${id}: analizator dźwięku pominięty:`, e);
        }
      }
    }

    camActiveRef.current = { ...camActiveRef.current, [id]: true };
    setCamActive((prev) => ({ ...prev, [id]: true }));
  }, [ensureAudio, routeMic]);

  const stopCam = useCallback((id: CamId) => {
    const stream = camStreamsRef.current[id];
    if (stream && !camExternalRef.current[id]) {
      stream.getTracks().forEach((t) => t.stop());
    }
    camStreamsRef.current[id] = null;
    camExternalRef.current[id] = false;

    const src = camSourceRef.current[id];
    if (src) { try { src.disconnect(); } catch { /* już odpięty */ } }
    camSourceRef.current[id] = null;
    camAnalyserRef.current[id] = null;

    const el = camVideoRefs.current[id];
    if (el) el.srcObject = null;

    camActiveRef.current = { ...camActiveRef.current, [id]: false };
    setCamActive((prev) => ({ ...prev, [id]: false }));
  }, []);

  /**
   * Odpala gniazdo kamery. Telefony wpinają się jako wirtualne kamery
   * (DroidCam/Iriun) albo przez `guestStream` — dla Katedry to zwykłe wejścia.
   */
  const startCam = useCallback(async (id: CamId, deviceId?: string) => {
    const wanted = deviceId ?? camDevice[id];
    const video: MediaTrackConstraints = wanted
      ? { deviceId: { exact: wanted }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }
      : { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };

    ensureAudio();
    try {
      // Najpierw z dźwiękiem — reżyser potrzebuje wiedzieć, kto mówi.
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video, audio: true });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
      }
      attachCamStream(id, stream);
      void refreshDevices(); // po zgodzie etykiety urządzeń przestają być puste
    } catch (err) {
      console.error(`[PodcastCore] ${id}: brak dostępu do kamery:`, err);
      setRelayMsg(`Gniazdo ${id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [attachCamStream, camDevice, ensureAudio, refreshDevices]);

  // Gość z zewnątrz (WebRTC) — ląduje w CAM 2, jeśli gniazdo wolne.
  useEffect(() => {
    if (!guestStream) return;
    if (camStreamsRef.current.CAM_2_PHONE_A) return;
    attachCamStream('CAM_2_PHONE_A', guestStream, true);
  }, [guestStream, attachCamStream]);

  /**
   * 📱 Telefon z Panelu Podłączeń → gniazdo kamery.
   *
   * Szuka WOLNEGO gniazda telefonu (CAM 2, potem CAM 3), bo Suweren ma dwa
   * telefony i drugi nie może wyrzucać pierwszego. Gdy oba zajęte, świadomie
   * podmieniamy CAM 2 i mówimy o tym w pasku — cicha podmiana wyglądałaby
   * jak zniknięcie ujęcia bez powodu.
   */
  const przyjmijGoscia = useCallback((strumien: MediaStream | null, nazwa: string) => {
    if (!strumien) return;
    const wolne: CamId | undefined =
      (['CAM_2_PHONE_A', 'CAM_3_PHONE_B'] as CamId[]).find((id) => !camStreamsRef.current[id]);
    const cel: CamId = wolne ?? 'CAM_2_PHONE_A';
    attachCamStream(cel, strumien, true);
    setRelayMsg(
      wolne
        ? `📱 „${nazwa}" wszedł na ${cel.startsWith('CAM_2') ? 'CAM 2' : 'CAM 3'}.`
        : `📱 „${nazwa}" zajął CAM 2 — oba gniazda telefonów były zajęte, poprzednie ujęcie zeszło.`
    );
  }, [attachCamStream]);

  const toggleMic = useCallback(() => {
    // Wycisza to, co NAPRAWDĘ idzie na antenę — osobny mikrofon albo gniazdo kamery.
    const stream = micStreamRef.current ?? camStreamsRef.current[micSlotRef.current];
    const track = stream?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setIsMicMuted(!track.enabled);
  }, []);

  // ═════════════════════════════════════════════════════════════════════════════
  //  AI ORB — wizualizacja reagująca na dźwięk
  // ═════════════════════════════════════════════════════════════════════════════

  const drawOrb = useCallback(() => {
    const canvas = orbCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Jedna pętla rAF na Orb — przy przełączeniu źródła dźwięku nie mnożymy klatek.
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);

    const bufferLength = 64;
    const dataArray = new Uint8Array(bufferLength);

    const render = () => {
      // Analizator czytany co klatkę — Orb podłapuje zmianę źródła w locie.
      const analyser = orbAnalyserRef.current;
      if (analyser) {
        analyser.getByteFrequencyData(dataArray);
      } else {
        for (let i = 0; i < bufferLength; i++) dataArray[i] = Math.sin(Date.now() * 0.005 + i) * 20 + 30;
      }

      let sum = 0;
      for (let i = 0; i < bufferLength; i++) sum += dataArray[i];
      const avgAmplitude = sum / bufferLength;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const centerX = canvas.width / 2;
      const centerY = canvas.height / 2;
      const baseRadius = 60 + (avgAmplitude / 255) * 45;

      const gradient = ctx.createRadialGradient(centerX, centerY, baseRadius * 0.2, centerX, centerY, baseRadius * 1.8);
      gradient.addColorStop(0, 'rgba(0, 240, 255, 0.9)');
      gradient.addColorStop(0.5, 'rgba(138, 43, 226, 0.5)');
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(centerX, centerY, baseRadius * 1.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(centerX, centerY, baseRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#00f0ff';
      ctx.shadowColor = '#00f0ff';
      ctx.shadowBlur = 25;
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.beginPath();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      for (let i = 0; i < bufferLength; i++) {
        const angle = (i / bufferLength) * Math.PI * 2;
        const offset = (dataArray[i] / 255) * 20;
        const x = centerX + Math.cos(angle) * (baseRadius + 12 + offset);
        const y = centerY + Math.sin(angle) * (baseRadius + 12 + offset);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();

      animFrameRef.current = requestAnimationFrame(render);
    };

    render();
  }, []);

  // Głos AI Orba z zewnętrznego źródła — przez profil Sonica, w głośniki i na antenę.
  useEffect(() => {
    if (!audioStreamSource) return;
    const isNode = typeof AudioNode !== 'undefined' && audioStreamSource instanceof AudioNode;
    const ctx = isNode ? (audioStreamSource as AudioNode).context : ensureAudio();
    if (!ctx) return;

    try {
      const source: AudioNode = isNode
        ? (audioStreamSource as AudioNode)
        : (ctx as AudioContext).createMediaStreamSource(audioStreamSource as MediaStream);

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;

      const tail: AudioNode = sonicOn ? createSonicChain(ctx, source) : source;
      tail.connect(analyser);
      tail.connect(ctx.destination);

      // Węzeł z obcego kontekstu nie wejdzie na naszą magistralę — Web Audio
      // nie łączy kontekstów. Mówimy to wprost zamiast udawać, że leci na antenę.
      if (ctx === audioCtxRef.current && mixDestRef.current) tail.connect(mixDestRef.current);
      else if (isNode) console.warn('[PodcastCore] Głos Orba z obcego AudioContext — słychać go lokalnie, ale nie wejdzie na transmisję.');

      orbAnalyserRef.current = analyser;
      orbSpeakingRef.current = true;
      drawOrb();
    } catch (e) {
      console.warn('[PodcastCore] Tor głosu Orba pominięty:', e);
    }
  }, [audioStreamSource, sonicOn, ensureAudio, drawOrb]);

  // ═════════════════════════════════════════════════════════════════════════════
  //  REŻYSER AI — kto mówi, ten jest na wizji
  // ═════════════════════════════════════════════════════════════════════════════

  const cutTo = useCallback((src: ProgramSource) => {
    programRef.current = src;
    setProgram(src);
  }, []);

  const lastCutRef = useRef(0);

  const manualCut = useCallback((src: ProgramSource) => {
    setDirectorMode('MANUAL');
    directorRef.current = 'MANUAL';
    lastCutRef.current = Date.now();
    cutTo(src);
  }, [cutTo]);

  useEffect(() => {
    const readLevel = (analyser: AnalyserNode | null): number => {
      if (!analyser) return 0;
      const buf = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i];
      return sum / buf.length;
    };

    const tick = () => {
      const next: Record<string, number> = {};
      for (const id of CAM_IDS) {
        next[id] = camActiveRef.current[id] ? readLevel(camAnalyserRef.current[id]) : 0;
      }
      next.ORB = orbSpeakingRef.current ? readLevel(orbAnalyserRef.current) : 0;
      levelsRef.current = next;
      setLevels(next);

      if (directorRef.current !== 'AUTO') return;

      const now = Date.now();
      if (now - lastCutRef.current < MIN_SHOT_MS) return;

      // Orb ma pierwszeństwo: gdy mówi AI, kamera idzie na Orba.
      let best: ProgramSource | null = null;
      if (next.ORB > SPEAK_THRESHOLD) {
        best = 'ORB';
      } else {
        let bestLevel = SPEAK_THRESHOLD;
        for (const id of CAM_IDS) {
          if (!camActiveRef.current[id]) continue;
          if (next[id] > bestLevel) { bestLevel = next[id]; best = id; }
        }
      }

      if (!best) {
        // Cisza na planie — trzymamy ujęcie, chyba że źródło programowe padło.
        const current = programRef.current;
        if (current !== 'ORB' && !camActiveRef.current[current]) {
          const fallback = CAM_IDS.find((id) => camActiveRef.current[id]);
          if (fallback) { lastCutRef.current = now; cutTo(fallback); }
        }
        return;
      }

      if (best !== programRef.current) {
        lastCutRef.current = now;
        cutTo(best);
      }
    };

    const timer = window.setInterval(tick, DIRECTOR_TICK_MS);
    return () => window.clearInterval(timer);
  }, [cutTo]);

  // ═════════════════════════════════════════════════════════════════════════════
  //  KANWA PROGRAMOWA — to, co realnie leci w świat (1920×1080)
  // ═════════════════════════════════════════════════════════════════════════════

  useEffect(() => {
    const canvas = compositeCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    /** Rysuje wideo „na kadr" (cover) — bez czarnych pasów i bez rozciągania. */
    const drawCover = (el: HTMLVideoElement | null, x: number, y: number, w: number, h: number): boolean => {
      if (!el || el.readyState < 2 || !el.videoWidth || !el.videoHeight) return false;
      const srcRatio = el.videoWidth / el.videoHeight;
      const dstRatio = w / h;
      let sx = 0, sy = 0, sw = el.videoWidth, sh = el.videoHeight;
      if (srcRatio > dstRatio) { sw = el.videoHeight * dstRatio; sx = (el.videoWidth - sw) / 2; }
      else { sh = el.videoWidth / dstRatio; sy = (el.videoHeight - sh) / 2; }
      ctx.drawImage(el, sx, sy, sw, sh, x, y, w, h);
      return true;
    };

    const drawPlaceholder = (label: string, x: number, y: number, w: number, h: number) => {
      ctx.fillStyle = '#0b0d14';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
      ctx.fillStyle = 'rgba(148,163,184,0.65)';
      ctx.font = `${Math.round(h / 14)}px monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(label, x + w / 2, y + h / 2);
      ctx.textAlign = 'left';
    };

    const drawOrbInto = (x: number, y: number, size: number) => {
      const orb = orbCanvasRef.current;
      if (orb) ctx.drawImage(orb, x, y, size, size);
    };

    const labelOf = (src: ProgramSource): string =>
      src === 'ORB' ? 'AI ORB' : (CAM_SLOTS.find((s) => s.id === src)?.label ?? src);

    let lastDraw = 0;
    const paint = () => {
      const W = canvas.width;
      const H = canvas.height;

      ctx.fillStyle = '#090a0f';
      ctx.fillRect(0, 0, W, H);

      const prog = programRef.current;
      const mode = layoutRef.current;

      if (mode === 'QUAD') {
        // Multiview 2×2 — cztery gniazda naraz, ramka na źródle programowym.
        const cw = W / 2, ch = H / 2;
        CAM_SLOTS.forEach((slot, i) => {
          const x = (i % 2) * cw;
          const y = Math.floor(i / 2) * ch;
          const drawn = camActiveRef.current[slot.id] && drawCover(camVideoRefs.current[slot.id], x, y, cw, ch);
          if (!drawn) drawPlaceholder(`${slot.tag} — ${slot.label}`, x, y, cw, ch);
          if (slot.id === prog) {
            ctx.strokeStyle = '#00f0ff';
            ctx.lineWidth = 6;
            ctx.strokeRect(x + 3, y + 3, cw - 6, ch - 6);
          }
        });
        drawOrbInto(W / 2 - 140, H - 300, 280);
      } else {
        // PROGRAM / PIP — pełny kadr źródła programowego.
        if (prog === 'ORB') {
          drawPlaceholder('', 0, 0, W, H);
          drawOrbInto(W / 2 - 320, H / 2 - 320, 640);
        } else {
          const drawn = camActiveRef.current[prog] && drawCover(camVideoRefs.current[prog], 0, 0, W, H);
          if (!drawn) drawPlaceholder(`${labelOf(prog)} — BRAK SYGNAŁU`, 0, 0, W, H);
          drawOrbInto(W - 320, H - 320, 280);
        }

        if (mode === 'PIP') {
          // Pasek podglądów pozostałych źródeł — reżyserka na wizji.
          const pw = 300, ph = 169, gap = 16;
          const others = CAM_IDS.filter((id) => id !== prog && camActiveRef.current[id]);
          others.slice(0, 3).forEach((id, i) => {
            const x = gap;
            const y = gap + i * (ph + gap);
            if (!drawCover(camVideoRefs.current[id], x, y, pw, ph)) drawPlaceholder(labelOf(id), x, y, pw, ph);
            ctx.strokeStyle = 'rgba(0,240,255,0.35)';
            ctx.lineWidth = 3;
            ctx.strokeRect(x, y, pw, ph);
          });
        }
      }

      // Belka: nazwa ujęcia + realny stan transmisji i nagrania.
      const barY = H - 70;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, barY, W, 70);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '28px monospace';
      ctx.fillText(`TeO STUDIO // ${labelOf(prog)}`, 32, barY + 45);

      let badgeX = W - 32;
      const badge = (text: string, color: string) => {
        ctx.font = 'bold 24px monospace';
        const w = ctx.measureText(text).width + 32;
        badgeX -= w + 12;
        ctx.fillStyle = color;
        ctx.fillRect(badgeX, barY + 18, w, 34);
        ctx.fillStyle = '#000';
        ctx.fillText(text, badgeX + 16, barY + 43);
      };
      if (recRef.current) {
        const elapsed = recStartRef.current ? (Date.now() - recStartRef.current) / 1000 : 0;
        badge(`● REC ${fmtClock(elapsed)}`, '#f59e0b');
      }
      if (liveRef.current) badge('● LIVE', '#ef4444');

      lastDraw = Date.now();
    };

    const loop = () => {
      paint();
      compositeAnimRef.current = requestAnimationFrame(loop);
    };
    loop();

    // 🛡️ Watchdog: rAF zamiera w ukrytej/zminimalizowanej karcie — dorysowujemy
    // klatki timerem, żeby nagranie i transmisja nie zamarzły, gdy okno zniknie
    // Suwerenowi z oczu. (Timer w tle Chrome dławi do ~1 Hz — to wciąż żywy obraz,
    // nie zero bajtów.)
    const watchdog = window.setInterval(() => {
      if (Date.now() - lastDraw > 400) paint();
    }, 250);

    return () => {
      if (compositeAnimRef.current) cancelAnimationFrame(compositeAnimRef.current);
      window.clearInterval(watchdog);
    };
  }, []);

  // ═════════════════════════════════════════════════════════════════════════════
  //  TRANSPORT — miks A/V z kanwy
  // ═════════════════════════════════════════════════════════════════════════════

  /**
   * Strumień, który wychodzi z Katedry: obraz z kanwy programowej
   * + dźwięk z magistrali (mikrofon + głos Orba). Bez tej drugiej połowy
   * transmisja była niema — i to była właśnie „głuchota".
   */
  /** Kanały, które realnie pójdą na antenę: włączone I z kluczem na Moście. */
  const kanalyCzynne = kanaly.filter((k) => k.wlaczony && k.gotowy);

  const buildMixStream = useCallback((fps: number): MediaStream | null => {
    const canvas = compositeCanvasRef.current;
    if (!canvas) return null;
    const ctx = ensureAudio();
    const video = canvas.captureStream(fps);
    // ⚠️ Zawieszony AudioContext (polityka autoplay) nie oddaje ANI JEDNEJ próbki —
    // muxer czekałby na audio w nieskończoność i plik zostałby ZEROWY. Ścieżkę
    // dźwięku wpinamy tylko, gdy kontekst realnie chodzi; inaczej jedziemy samym
    // obrazem i mówimy to wprost. (Klik Suwerena w przycisk = gest → resume działa.)
    const audioReady = !!ctx && ctx.state === 'running' && !!mixDestRef.current;
    if (!audioReady) console.warn('[PodcastCore] AudioContext zawieszony — strumień bez ścieżki audio.');
    const audio = audioReady ? mixDestRef.current!.stream.getAudioTracks() : [];
    return new MediaStream([...video.getVideoTracks(), ...audio]);
  }, [ensureAudio]);

  const stopBroadcast = useCallback(() => {
    const rec = relayRecorderRef.current;
    if (rec && rec.state !== 'inactive') { try { rec.stop(); } catch { /* już stanął */ } }
    relayRecorderRef.current = null;

    const ws = relayWsRef.current;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      try { ws.close(1000, 'stop'); } catch { /* noop */ }
    }
    relayWsRef.current = null;

    setIsBroadcasting(false);
    onStreamStateChange?.(false);
  }, [onStreamStateChange]);

  const startBroadcast = useCallback(() => {
    if (relayWsRef.current) return;

    const stream = buildMixStream(30);
    if (!stream) { setRelayMsg('Brak kanwy kompozycji — nie mam czego nadawać.'); return; }

    const url = wsUrl || bridgeWs('/api/rtmp-relay?vkbps=4500&fps=30');
    setRelayMsg(`Pukam do Mostu: ${url}`);

    try {
      const ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      relayWsRef.current = ws;

      ws.onopen = () => {
        try {
          const recorder = new MediaRecorder(stream, {
            mimeType: pickMimeType(),
            videoBitsPerSecond: 4_500_000,
            audioBitsPerSecond: 128_000,
          });
          recorder.ondataavailable = (ev) => {
            if (ev.data.size > 0 && ws.readyState === WebSocket.OPEN) ws.send(ev.data);
          };
          recorder.start(250); // paczka co 250 ms — kompromis opóźnienie/stabilność
          relayRecorderRef.current = recorder;
          setIsBroadcasting(true);
          onStreamStateChange?.(true);
        } catch (e) {
          setRelayMsg(`MediaRecorder nie wystartował: ${e instanceof Error ? e.message : String(e)}`);
          stopBroadcast();
        }
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as { type: string; message?: string; line?: string; target?: string; code?: number };
          if (msg.type === 'live')       setRelayMsg(`● NA ANTENIE → ${msg.target ?? 'RTMP'}`);
          else if (msg.type === 'error') { setRelayMsg(`Most: ${msg.message ?? 'błąd'}`); stopBroadcast(); }
          else if (msg.type === 'ended') { setRelayMsg(`Relay zakończony (ffmpeg ${msg.code}).`); stopBroadcast(); }
          else if (msg.type === 'ffmpeg') setRelayMsg(`ffmpeg: ${msg.line ?? ''}`);
        } catch { /* nie-JSON — ignorujemy */ }
      };

      ws.onerror = () => {
        setRelayMsg('Kanał relaya nieosiągalny — czy Most Wiesia stoi?');
        stopBroadcast();
      };

      ws.onclose = () => {
        if (relayWsRef.current === ws) stopBroadcast();
      };
    } catch (e) {
      setRelayMsg(`Nie mogę otworzyć kanału: ${e instanceof Error ? e.message : String(e)}`);
      relayWsRef.current = null;
    }
  }, [buildMixStream, onStreamStateChange, stopBroadcast, wsUrl]);

  // ─── Lokalny recorder — fizyczny plik na dysku Suwerena ──────────────────────

  const stopRecording = useCallback(() => {
    const rec = fileRecorderRef.current;
    if (rec && rec.state !== 'inactive') { try { rec.stop(); } catch { /* już stanął */ } }
    fileRecorderRef.current = null;

    const ws = fileWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      // Chwila zwłoki: ostatnia paczka MediaRecordera musi zdążyć wyjść, potem
      // prosimy Most o domknięcie pliku i czekamy na „saved" (ref zeruje onclose).
      setTimeout(() => {
        try { ws.send(JSON.stringify({ type: 'stop' })); } catch { /* noop */ }
        setTimeout(() => { try { ws.close(1000, 'stop'); } catch { /* noop */ } }, 3000);
      }, 400);
    } else if (ws) {
      try { ws.close(1000, 'stop'); } catch { /* noop */ }
      fileWsRef.current = null;
    }
    recStartRef.current = 0;
    setIsRecording(false);
  }, []);

  const startRecording = useCallback(() => {
    if (fileWsRef.current) return;

    const stream = buildMixStream(30);
    if (!stream) { setRecMsg('Brak kanwy kompozycji — nie mam czego nagrywać.'); return; }

    // Z REFÓW, nie ze stanu — patrz komentarz przy `episodeTitleRef`.
    const wantMp4Teraz = wantMp4Ref.current;
    const query = `?mp4=${wantMp4Teraz ? '1' : '0'}&title=${encodeURIComponent(episodeTitleRef.current || 'Odcinek')}`;
    const url = recorderUrl || bridgeWs(`/api/recorder${query}`);
    setRecMsg('Otwieram plik na dysku...');

    try {
      const ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      fileWsRef.current = ws;

      ws.onopen = () => {
        try {
          const recorder = new MediaRecorder(stream, {
            mimeType: pickMimeType(),
            videoBitsPerSecond: 6_000_000, // zapis na dysk może być hojniejszy niż antena
            audioBitsPerSecond: 160_000,
          });
          recorder.ondataavailable = (ev) => {
            if (ev.data.size > 0 && ws.readyState === WebSocket.OPEN) ws.send(ev.data);
          };
          recorder.start(1000);
          fileRecorderRef.current = recorder;
          recStartRef.current = Date.now();
          setIsRecording(true);
        } catch (e) {
          setRecMsg(`MediaRecorder nie wystartował: ${e instanceof Error ? e.message : String(e)}`);
          stopRecording();
        }
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as { type: string; message?: string; fileName?: string; dir?: string; bytes?: number; mp4?: boolean };
          if (msg.type === 'recording')  setRecMsg(`● NAGRYWAM → ${msg.dir ?? ''}\\${msg.fileName ?? ''}`);
          else if (msg.type === 'saved') {
            setRecMsg(`✅ Zapisano ${msg.fileName} (${((msg.bytes ?? 0) / 1048576).toFixed(1)} MB)${msg.mp4 ? ' — MP4 konwertuje się w tle' : ''}`);
            try { ws.close(1000, 'saved'); } catch { /* noop */ }
          }
          else if (msg.type === 'error') { setRecMsg(`Most: ${msg.message ?? 'błąd zapisu'}`); stopRecording(); }
        } catch { /* nie-JSON — ignorujemy */ }
      };

      ws.onerror = () => {
        setRecMsg('Kanał recordera nieosiągalny — czy Most Wiesia stoi?');
        stopRecording();
      };

      ws.onclose = () => {
        if (fileWsRef.current === ws) { fileWsRef.current = null; setIsRecording(false); }
      };
    } catch (e) {
      setRecMsg(`Nie mogę otworzyć kanału: ${e instanceof Error ? e.message : String(e)}`);
      fileWsRef.current = null;
    }
  }, [buildMixStream, recorderUrl, stopRecording]);

  // ═════════════════════════════════════════════════════════════════════════════
  //  STUDIO — status Mostu i klucz transmisji
  // ═════════════════════════════════════════════════════════════════════════════

  const refreshStudio = useCallback(async () => {
    try {
      const r = await fetch(`${getBridgeBase()}/api/studio/status`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json() as { ffmpeg?: boolean; rtmpConfigured?: boolean; rtmpKeyMasked?: string; recordingsDir?: string };
      setStudio({
        ffmpeg:         !!data.ffmpeg,
        rtmpConfigured: !!data.rtmpConfigured,
        rtmpKeyMasked:  data.rtmpKeyMasked ?? '',
        recordingsDir:  data.recordingsDir ?? '',
      });
    } catch {
      setStudio({ ffmpeg: false, rtmpConfigured: false, rtmpKeyMasked: '', recordingsDir: '' });
    }
  }, []);


  // ════════════════════════════════════════════════════════════════════════════
  //  📡 MULTISTREAM — kanały nadawania
  // ════════════════════════════════════════════════════════════════════════════

  const refreshKanaly = useCallback(async () => {
    try {
      const r = await fetch(`${getBridgeBase()}/api/studio/kanaly`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json() as { kanaly?: KanalNadawania[]; presety?: PresetRtmp[]; maxKanalow?: number };
      setKanaly(data.kanaly ?? []);
      setPresety(data.presety ?? []);
      if (data.maxKanalow) setMaxKanalow(data.maxKanalow);
    } catch {
      setKanaly([]);
      setPresety([]);
    }
  }, []);

  /**
   * Zapis kanału. `klucz` pomijamy, gdy Suweren go nie wpisał — Most zostawia wtedy
   * stary. Gdybyśmy wysłali maskę („••••-a1b2"), kanał straciłby klucz przy każdej
   * zmianie nazwy albo przełączeniu suwaka.
   */
  const zapiszKanalNaMoscie = useCallback(async (kanal: { id?: string; nazwa?: string; url?: string; klucz?: string; wlaczony?: boolean }) => {
    try {
      const r = await fetch(`${getBridgeBase()}/api/studio/kanaly`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(kanal),
      });
      const data = await r.json() as { success?: boolean; message?: string; kanaly?: KanalNadawania[] };
      if (!r.ok || !data.success) throw new Error(data.message ?? `HTTP ${r.status}`);
      setKanaly(data.kanaly ?? []);
      setRelayMsg(`🔐 Kanał zapisany na Moście (klucz nie wraca do przeglądarki).`);
      void refreshStudio();
      return true;
    } catch (e) {
      setRelayMsg(`Nie zapisałem kanału: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  }, [refreshStudio]);

  const usunKanalZMostu = useCallback(async (id: string) => {
    try {
      const r = await fetch(`${getBridgeBase()}/api/studio/kanaly/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await r.json() as { success?: boolean; message?: string; kanaly?: KanalNadawania[] };
      if (!r.ok || !data.success) throw new Error(data.message ?? `HTTP ${r.status}`);
      setKanaly(data.kanaly ?? []);
      void refreshStudio();
    } catch (e) {
      setRelayMsg(`Nie usunąłem kanału: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [refreshStudio]);

  // ═════════════════════════════════════════════════════════════════════════════
  //  KLONOWANIE GŁOSU
  // ═════════════════════════════════════════════════════════════════════════════

  const refreshVoice = useCallback(async () => {
    try {
      const r = await fetch(`${getBridgeBase()}/api/voice/status`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json() as { available?: boolean; voices?: string[] };
      setVoiceEngine({ available: !!data.available, voices: data.voices ?? [] });
    } catch {
      setVoiceEngine({ available: false, voices: [] });
    }
  }, []);

  /** Rysuje żywą falę z mikrofonu na małej kanwie panelu klonowania. */
  const startSampleWaveform = useCallback((stream: MediaStream) => {
    const canvas = sampleCanvasRef.current;
    const ctx2d = canvas?.getContext('2d');
    const audioCtx = ensureAudio();
    if (!canvas || !ctx2d || !audioCtx) return () => { /* brak kanwy/kontekstu — bez fali */ };

    let analyser: AnalyserNode | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    try {
      source = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser); // tylko analiza — żadnego wyjścia na głośniki (sprzężenie!)
    } catch {
      return () => { /* strumień bez audio */ };
    }

    const data = new Uint8Array(analyser.fftSize);
    const render = () => {
      analyser!.getByteTimeDomainData(data);
      const W = canvas.width, H = canvas.height;
      ctx2d.clearRect(0, 0, W, H);
      ctx2d.beginPath();
      ctx2d.lineWidth = 2;
      ctx2d.strokeStyle = '#a78bfa';
      for (let i = 0; i < data.length; i += 4) {
        const x = (i / data.length) * W;
        const y = (data[i] / 255) * H;
        if (i === 0) ctx2d.moveTo(x, y);
        else ctx2d.lineTo(x, y);
      }
      ctx2d.stroke();
      sampleAnimRef.current = requestAnimationFrame(render);
    };
    render();

    return () => {
      if (sampleAnimRef.current) cancelAnimationFrame(sampleAnimRef.current);
      sampleAnimRef.current = null;
      try { source?.disconnect(); } catch { /* już odpięty */ }
      const c = sampleCanvasRef.current;
      c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    };
  }, [ensureAudio]);

  /** Nagrywa 10 s próbki i odsyła ją do Mostu (`/api/voice/clone`). */
  const recordVoiceSample = useCallback(async () => {
    if (sampling) return;

    let source = micStreamRef.current ?? camStreamsRef.current[micSlotRef.current];
    let temporary: MediaStream | null = null;
    if (!source || source.getAudioTracks().length === 0) {
      try {
        temporary = await navigator.mediaDevices.getUserMedia({ audio: true });
        source = temporary;
      } catch (e) {
        setVoiceMsg(`Brak dostępu do mikrofonu: ${e instanceof Error ? e.message : String(e)}`);
        return;
      }
    }

    const audioOnly = new MediaStream(source.getAudioTracks());
    const stopWaveform = startSampleWaveform(audioOnly);
    const cleanup = () => {
      stopWaveform();
      temporary?.getTracks().forEach((t) => t.stop());
    };

    try {
      const recorder = new MediaRecorder(audioOnly);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => { if (ev.data.size > 0) chunks.push(ev.data); };

      recorder.onstop = async () => {
        cleanup();
        setSampling(false);
        setSampleProgress(100);
        try {
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          const sample = await blobToBase64(blob);
          setVoiceMsg('Wysyłam próbkę do Mostu...');
          const r = await fetch(`${getBridgeBase()}/api/voice/clone`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sample, voiceId: 'suweren' }),
          });
          const data = await r.json() as { success?: boolean; voiceId?: string; bytes?: number; message?: string };
          if (!r.ok || !data.success) throw new Error(data.message ?? `HTTP ${r.status}`);
          setVoiceMsg(`✅ Próbka zapisana lokalnie: ${data.voiceId} (${((data.bytes ?? 0) / 1024).toFixed(0)} kB)`);
          await refreshVoice();
          if (data.voiceId) setVoiceId(data.voiceId);
        } catch (e) {
          setVoiceMsg(`Próbka nie doszła: ${e instanceof Error ? e.message : String(e)}`);
        }
      };

      recorder.start();
      setSampling(true);
      setSampleProgress(0);
      setVoiceMsg('🎙️ Mów normalnie — zbieram 10 sekund...');

      const started = Date.now();
      const timer = window.setInterval(() => {
        const pct = Math.min(100, ((Date.now() - started) / 10_000) * 100);
        setSampleProgress(pct);
        if (pct >= 100) {
          window.clearInterval(timer);
          try { recorder.stop(); } catch { /* już stanął */ }
        }
      }, 100);
    } catch (e) {
      cleanup();
      setSampling(false);
      setVoiceMsg(`Nagrywanie próbki padło: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [refreshVoice, sampling]);

  /**
   * Głos Orba. Klon lokalny TYLKO gdy Suweren go wybrał i silnik faktycznie stoi —
   * inaczej lecimy domyślnym profilem SONIC przez syntezator przeglądarki.
   * Ta ścieżka nie dotyka GPU, więc nie ma z czego wysypać VRAM-u.
   */
  const speakWithBrowser = useCallback((text: string, profileId?: string) => {
    try {
      // Nieznany/niedostępny profil = bezszelestny powrót do SONIC, nigdy cisza.
      const profile = BROWSER_VOICE_PROFILES[profileId ?? ''] ?? BROWSER_VOICE_PROFILES[SONIC_VOICE_ID];
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'pl-PL';
      utter.rate = profile.rate;
      utter.pitch = profile.pitch;
      orbSpeakingRef.current = true;
      utter.onend = () => { orbSpeakingRef.current = false; };
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
    } catch (e) {
      orbSpeakingRef.current = false;
      console.warn('[PodcastCore] speechSynthesis niedostępny:', e);
    }
  }, []);

  /** Przestawia ORBA zdarzeniem. Cała logika siedzi w OrbStan — tu tylko zapis. */
  const orbZdarzenie = useCallback((zdarzenie: string) => {
    const nowy = orbNastepny(orbStanRef.current, zdarzenie);
    if (nowy === orbStanRef.current) return;
    orbStanRef.current = nowy;
    orbStanOdRef.current = Date.now();
    setOrbStan(nowy);
  }, []);

  /** Ręczne wymuszenie stanu — WYŁĄCZNIE do podglądu i testu z panelu Huba. */
  const orbWymusStan = useCallback((s: string) => {
    if (!ORB_STANY.includes(s)) return;
    orbStanRef.current = s;
    orbStanOdRef.current = Date.now();
    setOrbStan(s);
  }, []);

  const odswiezPamiecOrba = useCallback(async () => {
    try {
      const r = await fetch(`${getBridgeBase()}/api/orb/pamiec`);
      if (!r.ok) return;
      const d = await r.json();
      setOrbPamiec({ wymian: d.wymian ?? 0, faktow: d.faktow ?? 0 });
    } catch { /* most śpi — licznik zostaje, jaki był */ }
  }, []);

  useEffect(() => { void odswiezPamiecOrba(); }, [odswiezPamiecOrba]);
  useEffect(() => { orbPauzaRef.current = orbPauza; }, [orbPauza]);

  /** 🧹 Czyszczenie pamięci — zawsze z potwierdzeniem, bo tego się nie cofnie. */
  const wyczyscPamiecOrba = useCallback(async (co: 'wymiany' | 'wszystko') => {
    const pytanie = co === 'wszystko'
      ? 'Skasować CAŁĄ pamięć ORBA — rozmowy i ustalenia? Tego nie da się cofnąć.'
      : 'Skasować historię rozmów ORBA? Ustalenia zostaną.';
    if (!window.confirm(pytanie)) return;
    try {
      await fetch(`${getBridgeBase()}/api/orb/pamiec?co=${co}`, { method: 'DELETE' });
    } catch { /* most śpi — licznik odświeży się przy następnym wejściu */ }
    void odswiezPamiecOrba();
  }, [odswiezPamiecOrba]);

  /**
   * ⏱️ WATCHDOG. Tyka co sekundę i pilnuje dwóch rzeczy:
   *  1. stan przeterminowany → `idle` (ORB nigdy nie wisi),
   *  2. koniec mowy — klon ustawia `orbSpeakingRef`, ale profil przeglądarki
   *     nie daje nam sygnału końca, więc wymagamy DWÓCH cichych tyknięć.
   *     To jedyne miejsce, gdzie zgadujemy — i mówimy o tym wprost.
   */
  useEffect(() => {
    let cisza = 0;
    const zegar = window.setInterval(() => {
      const stan = orbStanRef.current;
      if (orbPrzeterminowany(stan, orbStanOdRef.current, Date.now())) {
        cisza = 0;
        orbWymusStan('idle');
        return;
      }
      if (stan === 'speaking') {
        cisza = orbSpeakingRef.current ? 0 : cisza + 1;
        if (cisza >= 2) { cisza = 0; orbZdarzenie('koniec-mowy'); }
      } else {
        cisza = 0;
      }
    }, 1000);
    return () => window.clearInterval(zegar);
  }, [orbWymusStan, orbZdarzenie]);

  /** ⏹️ Stop / Reset — przerywa odpowiedź w locie i sprowadza ORBA do ciszy. */
  const orbStop = useCallback(() => {
    try { orbAbortRef.current?.abort(); } catch { /* już zamknięte */ }
    orbAbortRef.current = null;
    orbSpeakingRef.current = false;
    try { window.speechSynthesis?.cancel(); } catch { /* przeglądarka bez syntezy */ }
    setOrbBusy(false);
    orbZdarzenie('stop');
    sluchamRef.current = false;
    setSluchamHasla(false);
  }, [orbZdarzenie]);

  // ═════════════════════════════════════════════════════════════════════════
  //  🎙️ GŁOS DO ORBA — lokalny Whisper, nic nie wychodzi z maszyny
  // ═════════════════════════════════════════════════════════════════════════
  //
  // Suweren (2026-12-02): „ciągle muszę pisać… czy jest potrzebne jakieś
  // specjalne API, coś jak Gemini Live". NIE JEST. Katedra ma wszystko:
  // `whisper-cli.exe`, modele i trasę `/api/voice/transcribe` (jej pliki
  // tymczasowe nazywają się `orb_voice_in_*` — ta trasa powstała dla Orba).
  // Sfera Centralna (`TeO_Orb.tsx`) rozmawia tak od dawna; Gość ORBA był
  // jedynym, który kazał pisać.
  //
  // ⏱️ Zmierzone na CPU (komentarz trasy, 2026-09-17): model `small` ~3 s na
  // 5 s nagrania. Dlatego nasłuch tnie dźwięk na okna po OKNO_NASLUCHU_MS,
  // a nie strumieniuje — strumień wymagałby serwera mowy, którego nie ma.

  const [nagrywamGlos, setNagrywamGlos] = useState(false);
  const [sluchamHasla, setSluchamHasla] = useState(false);
  const [glosMsg, setGlosMsg] = useState('');
  const [hasloOrba, setHasloOrba] = useState<string>(() => {
    try { return localStorage.getItem(HASLO_ORBA_KEY) || HASLO_DOMYSLNE; } catch { return HASLO_DOMYSLNE; }
  });
  useEffect(() => { try { localStorage.setItem(HASLO_ORBA_KEY, hasloOrba); } catch { /* noop */ } }, [hasloOrba]);

  const glosRecRef = useRef<MediaRecorder | null>(null);
  const sluchamRef = useRef(false);
  /**
   * ⚠️ `askOrb` powstaje NIŻEJ w tym komponencie. Gdyby głos trzymał go wprost
   * w tablicy zależności, React sięgnąłby po stałą przed jej inicjalizacją
   * (martwa strefa) i karta wywracałaby się przy pierwszym renderze.
   * Ref rozwiązuje to bez przestawiania pół pliku.
   */
  const askOrbRef = useRef<(pytanie: string) => void>(() => {});

  /**
   * Mikrofon dla ORBA = TEN SAM, który idzie na antenę.
   * Gdyby ORB otwierał własny, słyszałby co innego niż widzowie, a na jednej
   * karcie dźwiękowej dwa strumienie potrafią się wykluczyć.
   */
  const mikrofonOrba = useCallback(async (): Promise<MediaStream | null> => {
    const zAnteny = micStreamRef.current ?? camStreamsRef.current[micSlotRef.current];
    if (zAnteny && zAnteny.getAudioTracks().some((t) => t.readyState === 'live')) return zAnteny;
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      setGlosMsg(`Brak mikrofonu: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }, []);

  /**
   * Nagrywa okno dźwięku i oddaje transkrypcję z LOKALNEGO Whispera.
   * `ms = 0` znaczy „do czasu, aż ktoś zawoła `zatrzymajGlos`".
   * Pusty napis = cisza albo błąd (powód ląduje w `glosMsg`, nie w wyjątku).
   */
  const posluchaj = useCallback(async (ms: number): Promise<string> => {
    const stream = await mikrofonOrba();
    if (!stream) return '';
    const sciezka = new MediaStream(stream.getAudioTracks());

    let rec: MediaRecorder;
    try { rec = new MediaRecorder(sciezka); }
    catch (e) { setGlosMsg(`MediaRecorder odmówił: ${e instanceof Error ? e.message : String(e)}`); return ''; }

    const kawalki: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size > 0) kawalki.push(e.data); };
    glosRecRef.current = rec;
    rec.start();
    if (ms > 0) window.setTimeout(() => { try { rec.state === 'recording' && rec.stop(); } catch { /* już stoi */ } }, ms);

    const blob: Blob = await new Promise((resolve) => {
      rec.onstop = () => resolve(new Blob(kawalki, { type: rec.mimeType || 'audio/webm' }));
    });
    glosRecRef.current = null;
    if (!blob.size) return '';

    const base64 = await new Promise<string>((resolve, reject) => {
      const czytnik = new FileReader();
      czytnik.onloadend = () => resolve(String(czytnik.result));
      czytnik.onerror = reject;
      czytnik.readAsDataURL(blob);
    });

    try {
      const r = await fetch(`${getBridgeBase()}/api/voice/transcribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sample: base64, model: 'small' }),
      });
      const d = await r.json();
      if (!d.success) { setGlosMsg(d.message || 'Whisper nie rozpoznał mowy.'); return ''; }
      setGlosMsg('');
      return String(d.transcript || '').trim();
    } catch (e) {
      setGlosMsg(`Most nie odpowiedział: ${e instanceof Error ? e.message : String(e)}`);
      return '';
    }
  }, [mikrofonOrba]);

  const zatrzymajGlos = useCallback(() => {
    try { glosRecRef.current?.state === 'recording' && glosRecRef.current.stop(); } catch { /* noop */ }
  }, []);

  /** 🎙️ Naciśnij i mów — najpewniejsza droga, bez nasłuchu i bez hasła. */
  const mowDoOrba = useCallback(async () => {
    if (nagrywamGlos) { zatrzymajGlos(); return; }
    if (orbPauzaRef.current) { setGlosMsg('ORB w pauzie — włącz go w panelu.'); return; }
    setNagrywamGlos(true);
    orbZdarzenie('sluchaj');
    const uslyszane = await posluchaj(0);
    setNagrywamGlos(false);
    // Hasło w pytaniu nie przeszkadza — zdejmujemy je, gdyby padło z przyzwyczajenia.
    const pytanie = czyHaslo(uslyszane, hasloOrba) ? bezHasla(uslyszane, hasloOrba) : uslyszane;
    if (!pytanie) { orbZdarzenie('cisza'); setGlosMsg('Nie usłyszałem pytania.'); return; }
    setOrbPrompt(pytanie);
    askOrbRef.current(pytanie);
  }, [hasloOrba, nagrywamGlos, orbZdarzenie, posluchaj, zatrzymajGlos]);

  /**
   * 👂 Nasłuch hasła — okno po oknie, TYLKO gdy ORB milczy.
   *
   * ⚠️ UCZCIWIE: to kosztuje procesor. Każde okno to osobne uruchomienie
   * whisper-cli (~3 s pracy CPU na 5 s dźwięku), więc przy nagrywaniu odcinka
   * i renderach na karcie nasłuch bywa zbędnym obciążeniem. Dlatego jest
   * DOMYŚLNIE WYŁĄCZONY i gaśnie sam po `orbStop`.
   */
  useEffect(() => {
    if (!sluchamHasla) return;
    sluchamRef.current = true;
    let zyje = true;

    (async () => {
      while (zyje && sluchamRef.current) {
        // Gdy ORB myśli albo mówi, nie nasłuchujemy — inaczej usłyszałby siebie.
        if (orbStanRef.current !== 'idle' && orbStanRef.current !== 'listening') {
          await new Promise((r) => window.setTimeout(r, 1000));
          continue;
        }
        if (orbPauzaRef.current) { await new Promise((r) => window.setTimeout(r, 1000)); continue; }

        const uslyszane = await posluchaj(OKNO_NASLUCHU_MS);
        if (!zyje || !sluchamRef.current) break;
        if (!uslyszane || !czyHaslo(uslyszane, hasloOrba)) continue;

        const pytanie = bezHasla(uslyszane, hasloOrba);
        if (!pytanie) {
          // Samo wołanie bez pytania — ORB staje w „słucham" i czeka na okno.
          orbZdarzenie('sluchaj');
          setGlosMsg(`Słyszę „${hasloOrba}" — zadaj pytanie.`);
          continue;
        }
        setOrbPrompt(pytanie);
        askOrbRef.current(pytanie);
      }
    })();

    return () => { zyje = false; sluchamRef.current = false; };
  }, [hasloOrba, orbZdarzenie, posluchaj, sluchamHasla]);

  const speakOrb = useCallback(async (text: string) => {
    const line = text.trim();
    if (!orbVoiceOn || !line) return;

    // Profil przeglądarkowy (SONIC/ISKRA/ECHO) nie dotyka silnika klonu.
    // Klon fizyczny tylko gdy głos istnieje na liście I silnik faktycznie stoi.
    const isBrowserProfile = voiceId in BROWSER_VOICE_PROFILES;
    const useClone = !isBrowserProfile && voiceEngine.available && voiceEngine.voices.includes(voiceId);
    if (!useClone) { speakWithBrowser(line, isBrowserProfile ? voiceId : SONIC_VOICE_ID); return; }

    try {
      const r = await fetch(`${getBridgeBase()}/api/voice/speak`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: line, voiceId }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);

      const ctx = ensureAudio();
      if (!ctx) throw new Error('brak AudioContext');
      const buffer = await ctx.decodeAudioData(await r.arrayBuffer());

      const src = ctx.createBufferSource();
      src.buffer = buffer;

      const tail: AudioNode = sonicOn ? createSonicChain(ctx, src) : src;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      tail.connect(analyser);
      tail.connect(ctx.destination);
      if (mixDestRef.current) tail.connect(mixDestRef.current); // Orb słyszalny na antenie

      orbAnalyserRef.current = analyser;
      orbSpeakingRef.current = true;
      src.onended = () => { orbSpeakingRef.current = false; };
      src.start();
      drawOrb();
    } catch (e) {
      setVoiceMsg(`Silnik klonu milczy (${e instanceof Error ? e.message : String(e)}) — gram profilem SONIC.`);
      speakWithBrowser(line, SONIC_VOICE_ID);
    }
  }, [drawOrb, ensureAudio, orbVoiceOn, sonicOn, speakWithBrowser, voiceEngine.available, voiceId]);

  // ═════════════════════════════════════════════════════════════════════════════
  //  MÓZG ORBA — jedno zapytanie, dwa źródła inteligencji
  // ═════════════════════════════════════════════════════════════════════════════

  const askOrb = useCallback(async (question: string) => {
    const prompt = question.trim();
    if (!prompt || orbBusy) return;
    // Pauza znaczy pauzę — także dla pytania z telefonu.
    if (orbPauzaRef.current) { setOrbAnswer('(ORB w pauzie — włącz go w panelu sterowania.)'); return; }

    setOrbBusy(true);
    setOrbAnswer('');
    orbZdarzenie('pytanie');
    if (directorRef.current === 'AUTO') cutTo('ORB');

    const przerwij = new AbortController();
    orbAbortRef.current = przerwij;
    const base = getBridgeBase();
    const endpoint = brain === 'LOCAL' ? '/api/ollama' : '/api/gemini';
    const model = brain === 'LOCAL'
      ? (localStorage.getItem(LOCAL_MODEL_KEY) || 'gemma4')
      : CLOUD_MODEL;

    const rola =
      'Jesteś AI Orbem wideopodcastu Katedry OtakOS. Odpowiadaj po polsku, zwięźle (2-4 zdania), ' +
      'konkretnie i kończ jasnym wnioskiem albo propozycją działania — np. "Powinniśmy zoptymalizować ' +
      'zużycie energii o 15%". Bez wstępów i bez lania wody.';

    // 🧠 Pamięć z mostu: ustalenia + kilka ostatnich wymian. Pytamy TUŻ przed
    // odpowiedzią, więc kontekst jest zawsze świeży, a gdy most śpi — ORB
    // po prostu odpowiada bez pamięci, zamiast odmówić.
    let pamiec = '';
    try {
      const rp = await fetch(`${base}/api/orb/pamiec/kontekst`, { signal: przerwij.signal });
      if (rp.ok) pamiec = (await rp.json()).kontekst || '';
    } catch { /* bez pamięci też da się rozmawiać */ }
    const system = pamiec ? `${rola}

${pamiec}` : rola;

    let full = '';
    try {
      const res = await fetch(`${base}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, system, messages: [{ role: 'user', content: prompt }] }),
        signal: przerwij.signal,
      });
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

      // Strumień SSE — tekst dopisuje się na żywo, jak w rozmowie.
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const evt = JSON.parse(line.slice(6));
            if (evt.type === 'text' && evt.text) { full += evt.text; setOrbAnswer(full); }
            if (evt.type === 'error') throw new Error(evt.error);
          } catch { /* niedomknięty kawałek JSON — dojdzie w następnej porcji */ }
        }
      }

      if (!full.trim()) {
        setOrbAnswer(brain === 'LOCAL'
          ? '(Orb milczy — sprawdź, czy Ollama stoi i model jest pobrany.)'
          : '(Orb milczy — sprawdź klucz Gemini w Moście.)');
        orbZdarzenie('blad');
        return;
      }

      orbZdarzenie('odpowiedz');
      void speakOrb(full);

      // 🧠 Do pamięci trafia dopiero PEŁNA odpowiedź — urwany strumień
      // zapisałby półzdanie i ORB uczyłby się własnych awarii.
      void fetch(`${base}/api/orb/pamiec/wymiana`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pytanie: prompt, odpowiedz: full, mozg: brain }),
      }).then(() => odswiezPamiecOrba()).catch(() => { /* most śpi — rozmowa i tak się odbyła */ });

      // 💉 Wnioski prosto z anteny do Księgi Odbioru — jako zadania NEW dla Mechanika.
      const injected = KoomService.injectFromSpeech(full, persona);
      if (injected.length) {
        setInjectedCount((c) => c + injected.length);
        onPlanInjected?.(injected.map((p) => p.text));
      }
    } catch (e) {
      // Przerwanie Suwerena to NIE awaria — `orbStop` ustawił już ciszę.
      if (e instanceof Error && e.name === 'AbortError') {
        setOrbAnswer('(Przerwane.)');
      } else {
        setOrbAnswer(`(Most nieosiągalny: ${e instanceof Error ? e.message : String(e)})`);
        orbZdarzenie('blad');
      }
    } finally {
      orbAbortRef.current = null;
      setOrbBusy(false);
    }
  }, [brain, cutTo, odswiezPamiecOrba, onPlanInjected, orbBusy, orbZdarzenie, persona, speakOrb]);

  // Dopiero TU `askOrb` istnieje — głos (wyżej) sięga po niego refem.
  askOrbRef.current = askOrb;

  // ═════════════════════════════════════════════════════════════════════════════
  //  🎛️ PILOT — polecenia z telefonu (StoL)
  // ════════════════════════════════════════════════════════════════════════════

  /**
   * Świeże uchwyty dla pilota. Strumień SSE otwieramy RAZ (pusta lista zależności),
   * więc jego domknięcie widziałoby stan z pierwszego renderu — stąd lustro w ref.
   */
  /**
   * 🎛️ Wsadza urządzenie w gniazdo kamery. JEDNA droga dla selektu w Hubie
   * i dla polecenia z telefonu — gdyby były dwie, prędzej czy później
   * rozjechałyby się w tym, czy po zmianie trzeba przeładować strumień.
   */
  const wsadzUrzadzenie = useCallback((gniazdo: CamId, urzadzenie: string) => {
    setCamDevice((prev) => ({ ...prev, [gniazdo]: urzadzenie }));
    // Gniazdo, które nie jest włączone, dostanie urządzenie dopiero przy starcie.
    if (camActiveRef.current[gniazdo]) {
      stopCam(gniazdo);
      void startCam(gniazdo, urzadzenie);
    }
  }, [startCam, stopCam]);

  const pilotRef = useRef<{
    startBroadcast: () => void; stopBroadcast: () => void;
    startRecording: () => void; stopRecording: () => void;
    askOrb: (q: string) => void; toggleMic: () => void;
    isBroadcasting: boolean; isRecording: boolean; isMicMuted: boolean;
    layout: LayoutMode; program: ProgramSource; directorMode: DirectorMode;
    recSeconds: number; camActive: Record<CamId, boolean>; kanaly: KanalNadawania[];
    relayMsg: string; recMsg: string;
    devices: MediaDeviceInfo[]; camDevice: Record<CamId, string>;
    wsadzUrzadzenie: (gniazdo: CamId, urzadzenie: string) => void;
    orbPrompt: string; orbAnswer: string; orbBusy: boolean;
    orbStan: string; orbPauza: boolean; orbPamiec: { wymian: number; faktow: number };
    brain: BrainMode; setBrain: (m: BrainMode) => void; setOrbPrompt: (q: string) => void;
    micDevices: MediaDeviceInfo[]; micDevice: string; setMicDevice: (id: string) => void;
  } | null>(null);

  pilotRef.current = {
    startBroadcast, stopBroadcast, startRecording, stopRecording, askOrb, toggleMic,
    isBroadcasting, isRecording, isMicMuted, layout, program, directorMode,
    recSeconds, camActive, kanaly, relayMsg, recMsg,
    devices, camDevice, wsadzUrzadzenie,
    orbPrompt, orbAnswer, orbBusy, brain, setBrain, setOrbPrompt,
    orbStan, orbPauza, orbPamiec,
    micDevices, micDevice, setMicDevice,
  };

  useEffect(() => {
    const base = getBridgeBase();
    let zrodlo: EventSource | null = null;
    let ponow: number | null = null;
    let zamkniete = false;

    const wykonaj = (p: { polecenie: string; wartosc?: string; tekst?: string; tytul?: string; mp4?: boolean; gniazdo?: string; urzadzenie?: string }) => {
      const r = pilotRef.current;
      if (!r) return;
      setPilotOstatnie(`${p.polecenie}${p.wartosc ? ` = ${p.wartosc}` : ''}`);

      switch (p.polecenie) {
        case 'start-transmisje':
          if (!r.isBroadcasting) r.startBroadcast();
          break;
        case 'stop-transmisje':
          if (r.isBroadcasting) r.stopBroadcast();
          break;
        case 'start-nagranie':
          if (r.isRecording) break;
          // Tytuł i MP4 w refy PRZED startem — `setState` nie zdążyłby.
          if (p.tytul) { episodeTitleRef.current = p.tytul; setEpisodeTitle(p.tytul); }
          wantMp4Ref.current = p.mp4 === true;
          setWantMp4(p.mp4 === true);
          r.startRecording();
          break;
        case 'stop-nagranie':
          if (r.isRecording) r.stopRecording();
          break;
        case 'scena':
          if (p.wartosc) setLayout(p.wartosc as LayoutMode);
          break;
        case 'program':
          if (!p.wartosc) break;
          // Ręczne cięcie z telefonu nie ma sensu, dopóki reżyser tnie sam — przestawiamy go.
          setDirectorMode('MANUAL');
          directorRef.current = 'MANUAL';
          cutTo(p.wartosc as ProgramSource);
          break;
        case 'rezyser':
          if (p.wartosc) { setDirectorMode(p.wartosc as DirectorMode); directorRef.current = p.wartosc as DirectorMode; }
          break;
        case 'mikrofon': {
          const chceWyciszyc = p.wartosc === 'wylacz';
          if (chceWyciszyc !== r.isMicMuted) r.toggleMic();
          break;
        }
        case 'orb':
          if (!p.tekst) break;
          // Pytanie z telefonu ma być WIDOCZNE na ekranie Katedry — inaczej
          // przy stole nikt nie wie, skąd się wzięła odpowiedź ORBA.
          r.setOrbPrompt(p.tekst);
          r.askOrb(p.tekst);
          break;
        case 'orb-mozg':
          if (p.wartosc === 'LOCAL' || p.wartosc === 'CLOUD') r.setBrain(p.wartosc);
          break;
        case 'mikrofon-urzadzenie': {
          const id = String(p.urzadzenie ?? '');
          // Puste = wróć do dźwięku z gniazda kamery. Nieznane id odrzucamy:
          // lista mikrofonów żyje w tej karcie, nie w telefonie.
          if (id && !r.micDevices.some((d) => d.deviceId === id)) {
            setPilotOstatnie('mikrofon: nie znam tego urządzenia');
            break;
          }
          r.setMicDevice(id);
          break;
        }
        case 'kamera': {
          // Most sprawdził już nazwę gniazda; my pilnujemy, czy TA karta zna
          // to urządzenie — id przychodzi z telefonu, a lista żyje tutaj.
          // Puste = „wróć do domyślnego", więc przechodzi zawsze.
          const gniazdo = p.gniazdo as CamId | undefined;
          if (!gniazdo || !(gniazdo in r.camDevice)) break;
          const id = String(p.urzadzenie ?? '');
          if (id && !r.devices.some((d) => d.deviceId === id)) {
            setPilotOstatnie(`kamera: nie znam tego urządzenia`);
            break;
          }
          r.wsadzUrzadzenie(gniazdo, id);
          break;
        }
        default:
          break;
      }
    };

    const podlacz = () => {
      if (zamkniete) return;
      try {
        zrodlo = new EventSource(`${base}/api/studio/pilot/strumien`);
      } catch {
        return;   // przeglądarka bez EventSource — pilot po prostu nie działa
      }

      zrodlo.addEventListener('witaj', () => setPilotPodlaczony(true));
      zrodlo.addEventListener('polecenie', (ev) => {
        try { wykonaj(JSON.parse((ev as MessageEvent).data)); }
        catch { /* nie-JSON — ignorujemy */ }
      });
      zrodlo.onerror = () => {
        setPilotPodlaczony(false);
        try { zrodlo?.close(); } catch { /* noop */ }
        zrodlo = null;
        // Most może się restartować — wracamy po chwili zamiast gasnąć na dobre.
        if (!zamkniete && ponow === null) {
          ponow = window.setTimeout(() => { ponow = null; podlacz(); }, 4000);
        }
      };
    };
    podlacz();

    // Meldunek stanu — most sam z siebie NIE WIDZI kanwy, więc bez tego telefon
    // nie miałby skąd wiedzieć, czy coś leci. Serwis uznaje meldunek za świeży 25 s.
    const melduj = () => {
      const r = pilotRef.current;
      if (!r) return;
      const tresc = {
        live: r.isBroadcasting, nagrywa: r.isRecording,
        scena: r.layout, program: r.program, rezyser: r.directorMode,
        mikrofon: !r.isMicMuted, recSekundy: r.recSeconds,
        kamery: (Object.keys(r.camActive) as CamId[]).filter((id) => r.camActive[id]),
        kanaly: r.kanaly.filter((k) => k.wlaczony && k.gotowy).map((k) => k.nazwa),
        komunikat: r.relayMsg || r.recMsg || '',
        // Telefon nie ma jak zobaczyć kamer wpiętych do maszyny Katedry —
        // dlatego lista jedzie w meldunku. Puste `nazwa` = przeglądarka jeszcze
        // nie dostała zgody na kamerę i ukrywa etykiety; mówimy to wprost.
        urzadzenia: r.devices.map((d, i) => ({
          id: d.deviceId,
          nazwa: d.label || `Kamera ${i + 1} (nazwa ukryta do zgody)`,
        })),
        gniazda: (Object.keys(r.camDevice) as CamId[]).map((id) => ({
          gniazdo: id,
          urzadzenie: r.camDevice[id],
          czynne: r.camActive[id] === true,
        })),
        // Telefon pytał ORBA i nie dostawał NIC — pytanie szło, odpowiedź
        // zostawała w Katedrze. Teraz wraca tą samą drogą co reszta stanu.
        // Tniemy do 1200 znaków: to meldunek co 5 s, nie archiwum rozmowy.
        mikrofony: r.micDevices.map((d, i) => ({
          id: d.deviceId,
          nazwa: d.label || `Mikrofon ${i + 1} (nazwa ukryta do zgody)`,
        })),
        mikrofonUrzadzenie: r.micDevice,
        orb: {
          pytanie: r.orbPrompt.slice(0, 500),
          odpowiedz: r.orbAnswer.slice(0, 1200),
          pracuje: r.orbBusy,
          mozg: r.brain,
          // 🔮 Czysty event pod ekran telefonu. Starsza apka pola nie zna
          // i po prostu je pomija — nowego APK do tego NIE trzeba budować.
          stan: r.orbStan,
          opis: ORB_OPISY[r.orbStan as keyof typeof ORB_OPISY] ?? '',
          pauza: r.orbPauza,
          pamiec: r.orbPamiec,
        },
      };
      void fetch(`${base}/api/studio/pilot/stan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tresc),
      }).catch(() => { /* most śpi — następny meldunek za 5 s */ });
    };
    melduj();
    const zegar = window.setInterval(melduj, 5000);

    return () => {
      zamkniete = true;
      window.clearInterval(zegar);
      if (ponow !== null) window.clearTimeout(ponow);
      try { zrodlo?.close(); } catch { /* noop */ }
    };
  }, [cutTo]);

  // ═════════════════════════════════════════════════════════════════════════════
  //  CYKL ŻYCIA
  // ═════════════════════════════════════════════════════════════════════════════

  useEffect(() => {
    void startCam('CAM_4_WEBBY');
    void refreshDevices();
    void refreshVoice();
    void refreshStudio();
    void refreshKanaly();
    drawOrb();

    return () => {
      stopBroadcast();
      stopRecording();
      for (const id of CAM_IDS) stopCam(id);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (compositeAnimRef.current) cancelAnimationFrame(compositeAnimRef.current);
      try { window.speechSynthesis.cancel(); } catch { /* noop */ }
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      mixDestRef.current = null;
      if (ctx && ctx.state !== 'closed') void ctx.close();
    };
    // Montaż jednorazowy — sprzątanie korzysta z refów, nie ze stanu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ═════════════════════════════════════════════════════════════════════════════
  //  WIDOK
  // ═════════════════════════════════════════════════════════════════════════════

  const levelOf = (key: string): number => Math.min(100, ((levels[key] ?? 0) / 128) * 100);
  const programLabel = program === 'ORB' ? 'AI ORB' : (CAM_SLOTS.find((s) => s.id === program)?.label ?? program);

  return (
    <div className="relative w-full h-full min-h-[650px] bg-[#050608] text-white flex flex-col p-4 rounded-2xl border border-cyan-500/20 shadow-2xl overflow-y-auto backdrop-blur-xl">

      {/* --- GÓRNA BELKA: status + transport --- */}
      <div className="flex flex-wrap items-center justify-between gap-3 z-10 bg-black/40 px-5 py-3 rounded-xl border border-white/10 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <span className="w-3 h-3 rounded-full bg-cyan-400 animate-pulse" />
          <h2 className="text-sm font-semibold tracking-wider uppercase text-cyan-300">TeO Studio // Podcast 1/1</h2>
          <span className="text-[10px] font-mono px-2 py-1 rounded-md bg-white/5 border border-white/10 text-cyan-300">
            PROGRAM: {programLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['PROGRAM', 'QUAD', 'PIP'] as LayoutMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => setLayout(mode)}
              className={`px-3 py-1.5 rounded-md text-[11px] font-mono transition-all ${
                layout === mode
                  ? 'bg-cyan-500 text-black font-bold shadow-md shadow-cyan-500/30'
                  : 'bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              {mode}
            </button>
          ))}

          <button
            onClick={isRecording ? stopRecording : startRecording}
            title="Zapis fizycznego pliku .webm przez Most Wiesia"
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-xs uppercase tracking-widest transition-all shadow-lg ${
              isRecording
                ? 'bg-amber-500 text-black shadow-amber-500/40'
                : 'bg-white/5 border border-amber-500/40 text-amber-300 hover:bg-amber-500/20'
            }`}
          >
            {isRecording ? (
              <>
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse" />
                REC {fmtClock(recSeconds)} — STOP
              </>
            ) : (
              '● NAGRAJ ODCINEK'
            )}
          </button>

          <button
            onClick={isBroadcasting ? stopBroadcast : startBroadcast}
            className={`px-4 py-2 rounded-lg font-bold text-xs uppercase tracking-widest transition-all shadow-lg ${
              isBroadcasting
                ? 'bg-red-600 hover:bg-red-700 text-white shadow-red-600/50 animate-pulse'
                : 'bg-linear-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-black shadow-cyan-500/30'
            }`}
          >
            {isBroadcasting ? '● LIVE RTMP' : 'START BROADCAST'}
          </button>
        </div>
      </div>

      {/* --- PULPIT REŻYSERSKI: pasek 4 kamer + Orb NAD monitorem programowym --- */}
      <div className="flex flex-col gap-3 my-4">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-mono tracking-widest text-gray-400">🎥 PULPIT REŻYSERSKI</span>
          <div className="flex gap-1">
            {(['AUTO', 'MANUAL'] as DirectorMode[]).map((m) => (
              <button
                key={m}
                onClick={() => setDirectorMode(m)}
                title={m === 'AUTO' ? 'Cięcie po głosie — kto mówi, ten jest na wizji (min. ujęcie 2.5 s)' : 'Cięcie ręczne — klikasz miniaturę'}
                className={`px-3 py-1 rounded text-[10px] font-mono transition-all ${
                  directorMode === m ? 'bg-cyan-500 text-black font-bold shadow-md shadow-cyan-500/30' : 'bg-white/5 text-gray-400 hover:bg-white/10'
                }`}
              >
                {m === 'AUTO' ? '🤖 AUTOMAT' : '🎚️ MANUAL'}
              </button>
            ))}
          </div>
        </div>

        {/* Pasek podglądów — miniatury źródeł z VU meterami */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2">

          {CAM_SLOTS.map((slot) => (
            <div
              key={slot.id}
              onClick={() => manualCut(slot.id)}
              className={`relative rounded-lg overflow-hidden border cursor-pointer bg-black/60 aspect-video transition-all ${
                program === slot.id ? 'border-cyan-400 shadow-[0_0_16px_rgba(0,240,255,0.35)]' : 'border-white/10 hover:border-cyan-500/40'
              }`}
            >
              <video
                ref={(el) => { camVideoRefs.current[slot.id] = el; }}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${slot.id === 'CAM_4_WEBBY' ? 'transform -scale-x-100' : ''}`}
              />
              {!camActive[slot.id] && (
                <div className="absolute inset-0 flex items-center justify-center text-[10px] font-mono text-gray-500">
                  {slot.tag} — WOLNE
                </div>
              )}

              {/* VU meter — z tego reżyser czyta, kto mówi */}
              <div className="absolute left-0 right-0 bottom-0 h-1.5 bg-black/60">
                <div
                  className="h-full bg-linear-to-r from-emerald-400 via-yellow-300 to-red-500 transition-[width] duration-100"
                  style={{ width: `${levelOf(slot.id)}%` }}
                />
              </div>

              <div className="absolute top-1 left-1 flex items-center gap-1">
                <span className="bg-black/70 px-1.5 py-0.5 rounded-sm text-[9px] font-mono border border-white/10">{slot.tag}</span>
                {micSlot === slot.id && <span className="bg-emerald-500/80 text-black px-1.5 py-0.5 rounded-sm text-[9px] font-mono">MIC</span>}
              </div>

              <div className="absolute top-1 right-1 flex gap-1">
                <button
                  onClick={(e) => { e.stopPropagation(); setMicSlot(slot.id); }}
                  title="Ten wejście zostaje mikrofonem anteny"
                  className="bg-black/70 hover:bg-emerald-600/70 px-1.5 py-0.5 rounded-sm text-[9px] font-mono border border-white/10"
                >
                  🎙
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); if (camActive[slot.id]) stopCam(slot.id); else void startCam(slot.id); }}
                  className="bg-black/70 hover:bg-cyan-600/70 px-1.5 py-0.5 rounded-sm text-[9px] font-mono border border-white/10"
                >
                  {camActive[slot.id] ? '■' : '▶'}
                </button>
              </div>
            </div>
          ))}

          {/* Orb jako pełnoprawne ujęcie */}
          <div
            onClick={() => manualCut('ORB')}
            className={`relative rounded-lg overflow-hidden border cursor-pointer bg-black/60 aspect-video flex flex-col items-center justify-center transition-all ${
              program === 'ORB' ? 'border-cyan-400 shadow-[0_0_16px_rgba(0,240,255,0.35)]' : 'border-white/10 hover:border-cyan-500/40'
            }`}
          >
            <canvas ref={orbCanvasRef} width={240} height={240} className="w-16 h-16 md:w-20 md:h-20 rounded-full" />
            <span className="mt-1 text-[9px] font-mono tracking-widest text-cyan-300">AI ORB</span>
            <div className="absolute left-0 right-0 bottom-0 h-1.5 bg-black/60">
              <div
                className="h-full bg-linear-to-r from-violet-400 via-fuchsia-400 to-red-500 transition-[width] duration-100"
                style={{ width: `${levelOf('ORB')}%` }}
              />
            </div>
          </div>
        </div>

        {/* Monitor programowy = DOKŁADNIE to, co idzie w świat */}
        <div className="relative rounded-xl overflow-hidden border border-cyan-500/30 bg-black shadow-[0_0_30px_rgba(0,240,255,0.12)]">
          <canvas ref={compositeCanvasRef} width={1920} height={1080} className="w-full h-auto block" />
          <div className="absolute top-3 left-3 flex items-center gap-2">
            <span className="bg-black/70 px-2.5 py-1 rounded-md text-[10px] font-mono border border-white/10">
              PROGRAM 1920×1080
            </span>
            {isBroadcasting && <span className="bg-red-600 text-white px-2.5 py-1 rounded-md text-[10px] font-mono animate-pulse">● LIVE</span>}
            {isRecording && <span className="bg-red-600 text-white px-2.5 py-1 rounded-md text-[10px] font-mono animate-pulse">● REC {fmtClock(recSeconds)}</span>}
          </div>
        </div>
      </div>

      {/* --- PRZYPISANIE URZĄDZEŃ DO GNIAZD --- */}
      <div className="z-10 bg-black/40 px-4 py-3 rounded-xl border border-white/10 backdrop-blur-md mb-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] font-mono tracking-widest text-gray-400">🎛️ PRZYPISANIE KAMER</span>
          <button
            onClick={() => void refreshDevices()}
            className="px-2.5 py-1 rounded-sm text-[10px] font-mono bg-white/5 border border-white/10 hover:bg-white/10"
          >
            ODŚWIEŻ ({devices.length})
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {CAM_SLOTS.map((slot) => (
            <div key={slot.id} className="flex items-center gap-2">
              <span className="text-[10px] font-mono text-cyan-300 w-16 shrink-0">{slot.tag}</span>
              <select
                value={camDevice[slot.id]}
                onChange={(e) => wsadzUrzadzenie(slot.id, e.target.value)}
                className="flex-1 min-w-0 bg-black/50 border border-cyan-700/30 rounded-md px-2 py-1 text-[10px] text-slate-300 outline-hidden"
              >
                <option value="">— domyślne urządzenie —</option>
                {devices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Kamera ${i + 1}`}</option>
                ))}
              </select>
            </div>
          ))}
        </div>

        {/* 🎤 Mikrofon na antenie — JEDNO źródło, osobne od kamer. */}
        <div className="flex items-center gap-2 mt-2 pt-2 border-t border-white/10">
          <span className="text-[10px] font-mono text-emerald-300 w-16 shrink-0">🎤 MIC</span>
          <select
            value={micDevice}
            onChange={(e) => setMicDevice(e.target.value)}
            className="flex-1 min-w-0 bg-black/50 border border-emerald-700/30 rounded-md px-2 py-1 text-[10px] text-slate-300 outline-hidden"
          >
            <option value="">— z gniazda kamery ({micSlot.replace('CAM_', 'CAM ').replace(/_.*/, '')}) —</option>
            {micDevices.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Mikrofon ${i + 1}`}</option>
            ))}
          </select>
        </div>
        <div className="text-[9px] font-mono text-gray-500 mt-1 leading-relaxed">
          Na antenę idzie <b>jeden</b> mikrofon — dwa naraz to pogłos i sprzężenie.
          Wybrane urządzenie wygrywa z dźwiękiem doczepionym do kamery.
          Obróbka przeglądarki (redukcja szumu, auto-poziom) jest <b>wyłączona</b> —
          poziom ustaw na samym urządzeniu.
        </div>

        {/* 🔌 Podłączenia zewnętrzne: telefon przez Wi-Fi, grabber, wirtualna kamera. */}
        <PanelPodlaczen onGosc={przyjmijGoscia} />
      </div>

      {/* --- MÓZG ORBA (źródło inteligencji + wtrysk do Księgi + głosy) --- */}
      <div className="z-10 bg-black/40 px-4 py-3 rounded-xl border border-white/10 backdrop-blur-md mb-3 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-mono tracking-widest text-gray-400 mr-1">MÓZG ORBA:</span>

          {(['LOCAL', 'CLOUD'] as BrainMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => setBrain(mode)}
              title={mode === 'LOCAL'
                ? 'Gemma 4 na sprzęcie Suwerena — offline, zero tokenów chmury'
                : 'Gemini Flash przez Most — zużywa tokeny chmury'}
              className={`px-3 py-1.5 rounded-md text-[11px] font-mono transition-all ${
                brain === mode
                  ? mode === 'LOCAL'
                    ? 'bg-emerald-500 text-black font-bold shadow-md shadow-emerald-500/30'
                    : 'bg-amber-500 text-black font-bold shadow-md shadow-amber-500/30'
                  : 'bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              {mode === 'LOCAL' ? '🏠 LOCAL · Gemma 4' : '☁️ CLOUD · Flash'}
            </button>
          ))}

          <span className="text-[10px] font-mono text-gray-600">|</span>

          <button
            onClick={() => setPersona((p) => (p === 'ECHO' ? 'ISKRA' : 'ECHO'))}
            title="Pod tą flagą wniosek trafia do Księgi Odbioru"
            className="px-3 py-1.5 rounded-md text-[11px] font-mono bg-white/5 border border-white/10 hover:bg-white/10 transition-all"
            style={{ color: persona === 'ISKRA' ? '#f472b6' : '#22d3ee' }}
          >
            {persona === 'ISKRA' ? '🔥 ISKRA' : '🌊 ECHO'}
          </button>

          {injectedCount > 0 && (
            <span className="ml-auto text-[10px] font-mono text-amber-300 bg-amber-950/40 border border-amber-500/30 px-2.5 py-1 rounded-md">
              📖 {injectedCount} → KSIĘGA
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            value={orbPrompt}
            onChange={(e) => setOrbPrompt(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && askOrb(orbPrompt)}
            placeholder="Zapytaj AI Orba na antenie — wnioski lecą prosto do Księgi Odbioru..."
            className="flex-1 bg-black/50 border border-cyan-700/30 focus:border-cyan-500/60 rounded-lg px-3 py-2 text-xs text-slate-200 outline-hidden"
          />
          <button
            onClick={() => askOrb(orbPrompt)}
            disabled={orbBusy || !orbPrompt.trim()}
            className="px-4 py-2 rounded-lg text-[11px] font-bold uppercase tracking-widest bg-linear-to-r from-cyan-500 to-blue-600 text-black disabled:opacity-40 transition-all"
          >
            {orbBusy ? 'MYŚLI...' : 'ZAPYTAJ ORB'}
          </button>
        </div>

        {/* 🔮 STEROWANIE ORBEM — stan, przerwanie, pauza, pamięć. */}
        <div className="flex flex-wrap items-center gap-2 bg-black/30 border border-cyan-900/30 rounded-lg px-2.5 py-2">
          <span className="text-[9px] font-mono tracking-widest text-gray-500">STAN</span>
          {ORB_STANY.map((s) => (
            <button
              key={s}
              onClick={() => orbWymusStan(s)}
              title={`${ORB_OPISY[s as keyof typeof ORB_OPISY]} — kliknięcie WYMUSZA stan (podgląd/test)`}
              className={`px-2 py-0.5 rounded-sm text-[9px] font-mono border transition-colors ${
                orbStan === s
                  ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-200'
                  : 'bg-white/5 border-white/10 text-gray-400 hover:bg-white/10'
              }`}
            >
              {s}
            </button>
          ))}

          <button
            onClick={orbStop}
            className="px-2.5 py-0.5 rounded-sm text-[9px] font-mono bg-rose-900/40 border border-rose-500/40 text-rose-200 hover:bg-rose-900/60"
            title="Przerywa odpowiedź w locie i sprowadza ORBA do ciszy"
          >
            ⏹ STOP / RESET
          </button>

          <button
            onClick={() => setOrbPauza((p) => !p)}
            className={`px-2.5 py-0.5 rounded-sm text-[9px] font-mono border ${
              orbPauza
                ? 'bg-amber-900/40 border-amber-500/40 text-amber-200'
                : 'bg-emerald-900/30 border-emerald-500/30 text-emerald-200'
            }`}
            title={orbPauza ? 'ORB nie przyjmuje pytań — także z telefonu' : 'ORB odpowiada'}
          >
            {orbPauza ? '⏸ PAUZA' : '▶ AKTYWNY'}
          </button>

          <span className="ml-auto text-[9px] font-mono text-gray-400">
            🧠 {orbPamiec.wymian} wymian · {orbPamiec.faktow} ustaleń
          </span>
          <button
            onClick={() => void wyczyscPamiecOrba('wymiany')}
            className="px-2 py-0.5 rounded-sm text-[9px] font-mono bg-white/5 border border-white/10 text-gray-400 hover:bg-white/10"
            title="Kasuje historię rozmów, ustalenia zostają"
          >
            🧹 rozmowy
          </button>
          <button
            onClick={() => void wyczyscPamiecOrba('wszystko')}
            className="px-2 py-0.5 rounded-sm text-[9px] font-mono bg-white/5 border border-white/10 text-gray-400 hover:bg-white/10"
            title="Kasuje CAŁĄ pamięć ORBA"
          >
            🧹 wszystko
          </button>
        </div>

        {/* 🎙️ GŁOS — lokalny Whisper, nic nie wychodzi z maszyny. */}
        <div className="flex flex-wrap items-center gap-2 bg-black/30 border border-emerald-900/30 rounded-lg px-2.5 py-2">
          <button
            onClick={() => void mowDoOrba()}
            disabled={orbBusy && !nagrywamGlos}
            className={`px-3 py-1 rounded-md text-[10px] font-bold tracking-wider border transition-colors disabled:opacity-40 ${
              nagrywamGlos
                ? 'bg-rose-500/25 border-rose-400/60 text-rose-200 animate-pulse'
                : 'bg-emerald-900/30 border-emerald-500/40 text-emerald-200 hover:bg-emerald-900/50'
            }`}
            title="Naciśnij, mów, naciśnij jeszcze raz. Transkrybuje lokalny Whisper."
          >
            {nagrywamGlos ? '⏹ KONIEC — WYŚLIJ' : '🎙️ MÓW DO ORBA'}
          </button>

          <button
            onClick={() => setSluchamHasla((s) => !s)}
            className={`px-2.5 py-1 rounded-md text-[10px] font-mono border ${
              sluchamHasla
                ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                : 'bg-white/5 border-white/10 text-gray-400 hover:bg-white/10'
            }`}
            title="Nasłuch okien po 5 s. Każde okno to osobne uruchomienie Whispera — przy nagrywaniu odcinka obciąża procesor."
          >
            {sluchamHasla ? '👂 NASŁUCHUJE' : '👂 nasłuch hasła'}
          </button>

          <label className="text-[9px] font-mono text-gray-500">hasło</label>
          <input
            value={hasloOrba}
            onChange={(e) => setHasloOrba(e.target.value)}
            placeholder={HASLO_DOMYSLNE}
            className="w-28 bg-black/50 border border-white/10 rounded-md px-2 py-0.5 text-[10px] text-slate-300 outline-hidden"
            title="Co trzeba powiedzieć, żeby ORB odpowiedział. Puste = nasłuch głuchy."
          />

          {glosMsg && <span className="text-[9px] font-mono text-amber-300">{glosMsg}</span>}

          <span className="ml-auto text-[9px] font-mono text-gray-500">
            Whisper lokalnie · model small
          </span>
        </div>

        {orbAnswer && (
          <div className="text-[11px] leading-relaxed text-slate-300 bg-black/40 border border-cyan-900/40 rounded-lg p-2.5 max-h-28 overflow-y-auto whitespace-pre-wrap">
            <span className="font-bold" style={{ color: persona === 'ISKRA' ? '#f472b6' : '#22d3ee' }}>
              {persona === 'ISKRA' ? '🔥 ISKRA' : '🌊 ECHO'}:
            </span>{' '}
            {orbAnswer}
          </div>
        )}

        {/* 🎛️ SYSTEM KLONOWANIA GŁOSU — głos, którym Orb mówi na antenie */}
        <div className="pt-2.5 mt-1 border-t border-violet-500/25 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-mono tracking-widest text-violet-300 mr-1">🎛️ SYSTEM KLONOWANIA GŁOSU</span>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${
              voiceEngine.available
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                : 'bg-white/5 border-white/10 text-gray-400'
            }`}>
              SILNIK: {voiceEngine.available ? 'LOKALNY ONLINE' : 'OFFLINE → profil SONIC'}
            </span>
            <button
              onClick={() => void refreshVoice()}
              className="px-2 py-0.5 rounded-sm text-[10px] font-mono bg-white/5 border border-white/10 hover:bg-white/10"
            >
              ODŚWIEŻ
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => void recordVoiceSample()}
              disabled={sampling}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-[11px] font-mono border transition-all disabled:opacity-60 ${
                sampling
                  ? 'bg-red-950/50 border-red-500/60 text-red-200'
                  : 'bg-violet-600/30 border-violet-400/50 text-violet-100 hover:bg-violet-600/50'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${sampling ? 'bg-red-500 animate-ping' : 'bg-red-600'}`} />
              {sampling ? `NAGRYWAM... ${Math.round(sampleProgress)}%` : 'NAGRAJ PRÓBKĘ (10 sekund)'}
            </button>

            <select
              value={voiceId}
              onChange={(e) => setVoiceId(e.target.value)}
              title="Aktywny profil głosowy AI Orba"
              className="bg-black/50 border border-violet-700/40 rounded-md px-2 py-1.5 text-[11px] text-slate-200 outline-hidden"
            >
              <option value={SONIC_VOICE_ID}>🎚️ Domyślny SONIC — bezpieczny profil</option>
              <option value="ISKRA">🔥 ISKRA — wysoki, żywy</option>
              <option value="ECHO">🌊 ECHO — niski, spokojny</option>
              {voiceEngine.voices.map((v) => (
                <option key={v} value={v}>🗣️ Mój sklonowany głos: {v}{voiceEngine.available ? '' : ' (silnik offline)'}</option>
              ))}
            </select>

            <button
              onClick={() => setOrbVoiceOn((s) => !s)}
              className={`px-3 py-1.5 rounded-md text-[11px] font-mono transition-all border ${
                orbVoiceOn ? 'bg-violet-600/30 border-violet-400/50 text-violet-200' : 'bg-white/5 border-white/10 text-gray-500'
              }`}
            >
              🔊 GŁOS ORBA {orbVoiceOn ? 'ON' : 'OFF'}
            </button>

            <button
              onClick={() => setSonicOn((s) => !s)}
              title="Profil głosu Sonica — ocieplenie i stabilizacja pasma AI Orba"
              className={`px-3 py-1.5 rounded-md text-[11px] font-mono transition-all border ${
                sonicOn ? 'bg-violet-600/30 border-violet-400/50 text-violet-200' : 'bg-white/5 border-white/10 text-gray-500'
              }`}
            >
              🎚️ SONIC {sonicOn ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Żywa fala z mikrofonu + pasek postępu — kanwa zawsze w DOM (ref), widoczna przy nagrywaniu */}
          <canvas
            ref={sampleCanvasRef}
            width={600}
            height={64}
            className={`w-full h-16 rounded-md bg-black/50 border border-violet-500/30 ${sampling ? 'block' : 'hidden'}`}
          />
          {sampling && (
            <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
              <div className="h-full bg-linear-to-r from-violet-400 to-fuchsia-400 transition-all" style={{ width: `${sampleProgress}%` }} />
            </div>
          )}

          <p className="text-[10px] leading-relaxed text-gray-500">
            {voiceEngine.available
              ? 'Klon mówi lokalnie (XTTS/OpenVoice na :5002) i wchodzi na antenę przez profil SONIC.'
              : 'Brak fizycznego klonu → Orb mówi syntezatorem przeglądarki (zero VRAM, zero chmury). Ten tor słychać w pokoju, ale NIE wchodzi na transmisję — na antenę wejdzie dopiero klon z lokalnego silnika.'}
          </p>
          {voiceMsg && <p className="text-[10px] font-mono text-violet-300 break-all">{voiceMsg}</p>}
        </div>
      </div>

      {/* --- DOLNA BELKA: mikrofon, nagranie, antena --- */}
      <div className="z-10 bg-black/40 px-4 py-3 rounded-xl border border-white/10 backdrop-blur-md space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={toggleMic}
            className={`px-3 py-2 rounded-lg border text-[11px] font-mono transition-all ${
              isMicMuted ? 'bg-red-500/20 border-red-500 text-red-400' : 'bg-white/5 border-white/10 text-white hover:bg-white/10'
            }`}
          >
            {isMicMuted ? 'MIC OFF' : 'MIC ON'}
          </button>

          <input
            value={episodeTitle}
            onChange={(e) => setEpisodeTitle(e.target.value)}
            placeholder="Tytuł odcinka (nazwa pliku)"
            className="bg-black/50 border border-amber-700/30 focus:border-amber-500/60 rounded-lg px-3 py-2 text-[11px] text-slate-200 outline-hidden w-56"
          />

          <button
            onClick={() => setWantMp4((v) => !v)}
            title="Po zatrzymaniu Most przekonwertuje .webm → .mp4 w tle (obciąża CPU)"
            className={`px-3 py-2 rounded-lg text-[11px] font-mono border transition-all ${
              wantMp4 ? 'bg-amber-500/20 border-amber-500/50 text-amber-200' : 'bg-white/5 border-white/10 text-gray-500'
            }`}
          >
            → MP4 {wantMp4 ? 'TAK' : 'NIE'}
          </button>

          <span className="text-[10px] font-mono text-gray-500 truncate max-w-full">
            💾 {studio.recordingsDir || '(Most nie odpowiada)'}
          </span>
        </div>

        {/* ── Stan Mostu: ffmpeg, kanały, pilot ── */}
        <div className="flex flex-wrap items-center gap-2">
          <span className={`text-[10px] font-mono px-2 py-1 rounded border ${
            studio.ffmpeg ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300' : 'bg-red-950/40 border-red-500/40 text-red-300'
          }`}>
            ffmpeg: {studio.ffmpeg ? 'OK' : 'BRAK'}
          </span>
          <span className={`text-[10px] font-mono px-2 py-1 rounded border ${
            kanalyCzynne.length ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300' : 'bg-amber-950/40 border-amber-500/40 text-amber-300'
          }`}>
            {kanalyCzynne.length
              ? `na antenę pójdzie: ${kanalyCzynne.map((k) => k.nazwa).join(' + ')}`
              : 'Żaden kanał nie jest gotowy'}
          </span>
          <span
            title={pilotPodlaczony
              ? 'Telefon (StoL) może sterować tą kartą — miks powstaje tutaj.'
              : 'Most nie ma połączenia z tą kartą — telefon zobaczy „Katedra nie słucha".'}
            className={`text-[10px] font-mono px-2 py-1 rounded border ${
              pilotPodlaczony ? 'bg-sky-950/40 border-sky-500/40 text-sky-300' : 'bg-white/5 border-white/10 text-gray-500'
            }`}
          >
            🎛️ pilot: {pilotPodlaczony ? 'SŁUCHAM' : 'brak'}{pilotOstatnie ? ` · ${pilotOstatnie}` : ''}
          </span>
        </div>

        {/* ── 📡 Kanały nadawania (multistream) ── */}
        <div className="rounded-lg border border-cyan-900/40 bg-black/30 p-2 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono tracking-wider text-cyan-300">
              📡 KANAŁY NADAWANIA ({kanaly.length}/{maxKanalow})
            </span>
            <span className="text-[9px] font-mono text-gray-500">
              jedno kodowanie → wszystkie kanały naraz
            </span>
          </div>

          {kanaly.length === 0 && (
            <p className="text-[10px] font-mono text-gray-500">
              Brak kanałów. Dodaj pierwszy — klucz zostaje na Moście, do przeglądarki wraca sama maska.
            </p>
          )}

          {kanaly.map((k) => (
            <div key={k.id} className="flex flex-wrap items-center gap-2 border-t border-white/5 pt-2 first:border-t-0 first:pt-0">
              <button
                onClick={() => void zapiszKanalNaMoscie({ id: k.id, wlaczony: !k.wlaczony })}
                title={k.wlaczony ? 'Wyłącz ten kanał' : 'Włącz ten kanał'}
                className={`px-2 py-1 rounded text-[10px] font-mono border ${
                  k.wlaczony && k.gotowy ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                    : k.wlaczony ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                    : 'bg-white/5 border-white/10 text-gray-500'
                }`}
              >
                {k.wlaczony ? (k.gotowy ? '● ON' : '○ BEZ KLUCZA') : '○ OFF'}
              </button>

              <span className="text-[11px] font-mono text-slate-200 min-w-[90px]">{k.nazwa}</span>
              <span className="text-[9px] font-mono text-gray-500 truncate max-w-[240px]">{k.url}</span>
              <span className="text-[9px] font-mono text-gray-400">{k.kluczMaska || '—'}</span>

              {kluczKanalu?.id === k.id ? (
                <>
                  <input
                    type="password"
                    autoFocus
                    value={kluczKanalu.klucz}
                    onChange={(e) => setKluczKanalu({ id: k.id, klucz: e.target.value })}
                    onKeyDown={(e) => { if (e.key === 'Escape') setKluczKanalu(null); }}
                    placeholder="Nowy klucz transmisji"
                    className="flex-1 min-w-[160px] bg-black/50 border border-cyan-700/30 focus:border-cyan-500/60 rounded px-2 py-1 text-[10px] text-slate-200 outline-hidden"
                  />
                  <button
                    onClick={async () => {
                      if (await zapiszKanalNaMoscie({ id: k.id, klucz: kluczKanalu.klucz.trim() })) setKluczKanalu(null);
                    }}
                    disabled={!kluczKanalu.klucz.trim()}
                    className="px-2 py-1 rounded text-[10px] font-mono bg-white/5 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-40"
                  >
                    ZAPISZ
                  </button>
                  <button
                    onClick={() => setKluczKanalu(null)}
                    className="px-2 py-1 rounded text-[10px] font-mono bg-white/5 border border-white/10 text-gray-400"
                  >
                    ANULUJ
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={() => setKluczKanalu({ id: k.id, klucz: '' })}
                    className="px-2 py-1 rounded text-[10px] font-mono bg-white/5 border border-white/10 text-gray-300 hover:bg-white/10"
                  >
                    🔑 klucz
                  </button>
                  <button
                    onClick={() => void usunKanalZMostu(k.id)}
                    className="px-2 py-1 rounded text-[10px] font-mono bg-white/5 border border-red-500/30 text-red-300 hover:bg-red-500/15"
                  >
                    ✕
                  </button>
                </>
              )}
            </div>
          ))}

          {kanaly.length < maxKanalow && (
            <div className="flex flex-wrap items-center gap-2 border-t border-white/5 pt-2">
              {presety.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setNowyKanal({ nazwa: p.nazwa, url: p.url, klucz: '' })}
                  className="px-2 py-1 rounded text-[10px] font-mono bg-white/5 border border-white/10 text-gray-300 hover:bg-white/10"
                >
                  + {p.nazwa}
                </button>
              ))}
              <input
                value={nowyKanal.nazwa}
                onChange={(e) => setNowyKanal((v) => ({ ...v, nazwa: e.target.value }))}
                placeholder="Nazwa"
                className="w-28 bg-black/50 border border-white/10 focus:border-cyan-500/60 rounded px-2 py-1 text-[10px] text-slate-200 outline-hidden"
              />
              <input
                value={nowyKanal.url}
                onChange={(e) => setNowyKanal((v) => ({ ...v, url: e.target.value }))}
                placeholder="rtmp://… (adres ingest)"
                className="flex-1 min-w-[180px] bg-black/50 border border-white/10 focus:border-cyan-500/60 rounded px-2 py-1 text-[10px] text-slate-200 outline-hidden"
              />
              <input
                type="password"
                value={nowyKanal.klucz}
                onChange={(e) => setNowyKanal((v) => ({ ...v, klucz: e.target.value }))}
                placeholder="Klucz transmisji"
                className="w-40 bg-black/50 border border-white/10 focus:border-cyan-500/60 rounded px-2 py-1 text-[10px] text-slate-200 outline-hidden"
              />
              <button
                onClick={async () => {
                  const ok = await zapiszKanalNaMoscie({
                    nazwa: nowyKanal.nazwa.trim() || 'Kanał',
                    url: nowyKanal.url.trim(),
                    klucz: nowyKanal.klucz.trim(),
                    wlaczony: true,
                  });
                  if (ok) setNowyKanal({ nazwa: '', url: '', klucz: '' });
                }}
                disabled={!nowyKanal.url.trim() || !nowyKanal.klucz.trim()}
                className="px-3 py-1 rounded text-[10px] font-mono bg-white/5 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-40"
              >
                DODAJ KANAŁ
              </button>
            </div>
          )}
        </div>

        {(relayMsg || recMsg) && (
          <div className="text-[10px] font-mono text-gray-400 space-y-0.5 break-all">
            {relayMsg && <div>📡 {relayMsg}</div>}
            {recMsg && <div>💾 {recMsg}</div>}
          </div>
        )}
      </div>
    </div>
  );
};

export default PodcastCore;
