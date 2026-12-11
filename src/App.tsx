import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Check, History, Moon, QrCode, ScanLine, Sun, Upload, X } from 'lucide-react';
import { GeneratorView } from './components/GeneratorView';
import { HistoryView } from './components/HistoryView';
import { PayloadInspector } from './components/PayloadInspector';
import { InputMode, UploadedImageState, ViewfinderDeck } from './components/ViewfinderDeck';
import { ScanRecord, ScanSource } from './types/qr';
import { decodeImageFile, playDecodeChime } from './utils/qrDecoder';
import { parseQrPayload } from './utils/qrParser';

type AppTab = 'scanner' | 'history' | 'generator';
type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'aperture_qr_history_v1';
const SOUND_STORAGE_KEY = 'aperture_qr_sound_v1';
const THEME_STORAGE_KEY = 'aperture_qr_theme_v1';

const MAX_HISTORY_ITEMS = 100;
const VALID_SOURCES = new Set<ScanSource>(['camera', 'image', 'paste', 'sample']);

function loadHistory(): ScanRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: ScanRecord[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.raw === 'string' &&
        typeof item.timestamp === 'number' &&
        Number.isFinite(item.timestamp)
      ) {
        const source: ScanSource = VALID_SOURCES.has(item.source) ? item.source : 'image';
        const safeParsed =
          item.parsed &&
          typeof item.parsed === 'object' &&
          typeof item.parsed.kind === 'string' &&
          typeof item.parsed.summary === 'string' &&
          typeof item.parsed.typeLabel === 'string'
            ? item.parsed
            : parseQrPayload(item.raw);
        valid.push({
          id: item.id,
          raw: item.raw,
          parsed: safeParsed,
          source,
          timestamp: item.timestamp,
          pinned: Boolean(item.pinned),
        });
      }
    }
    return valid;
  } catch {
    return [];
  }
}

function trimHistoryPreservingPinned(records: ScanRecord[]): ScanRecord[] {
  if (records.length <= MAX_HISTORY_ITEMS) return records;
  const pinned = records.filter((r) => r.pinned);
  const unpinnedLimit = Math.max(0, MAX_HISTORY_ITEMS - pinned.length);
  const unpinned = records.filter((r) => !r.pinned).slice(0, unpinnedLimit);
  const keptIds = new Set([...pinned.map((r) => r.id), ...unpinned.map((r) => r.id)]);
  return records.filter((r) => keptIds.has(r.id)).slice(0, MAX_HISTORY_ITEMS);
}

function loadSoundPreference(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_STORAGE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

function loadThemePreference(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('scanner');
  const [inputMode, setInputMode] = useState<InputMode>('camera');
  const [theme, setTheme] = useState<ThemeMode>(() => loadThemePreference());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => loadSoundPreference());
  const [history, setHistory] = useState<ScanRecord[]>(() => loadHistory());
  const [activeRecordId, setActiveRecordId] = useState<string | null>(null);
  const [uploadedImage, setUploadedImage] = useState<UploadedImageState | null>(null);
  const [generatorSeed, setGeneratorSeed] = useState<{ raw: string; nonce: number } | undefined>(undefined);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inspectorRef = useRef<HTMLDivElement | null>(null);
  const prevPreviewUrlRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const uploadAttemptRef = useRef<number>(0);

  const scrollToInspector = useCallback(() => {
    inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(history.slice(0, 100)));
    } catch {
      // Ignore quota errors
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, String(soundEnabled));
    } catch {
      // Ignore storage errors
    }
  }, [soundEnabled]);

  const setUploadedImageSafely = useCallback((next: UploadedImageState | null) => {
    if (prevPreviewUrlRef.current && prevPreviewUrlRef.current !== next?.previewUrl) {
      URL.revokeObjectURL(prevPreviewUrlRef.current);
    }
    prevPreviewUrlRef.current = next?.previewUrl || null;
    setUploadedImage(next);
  }, []);

  useEffect(() => {
    return () => {
      if (prevPreviewUrlRef.current) {
        URL.revokeObjectURL(prevPreviewUrlRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const recordDecodedPayload = useCallback(
    (raw: string, source: ScanSource) => {
      if (soundEnabled) {
        playDecodeChime();
      }
      const parsed = parseQrPayload(raw);
      const record: ScanRecord = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        raw,
        parsed,
        source,
        timestamp: Date.now(),
        pinned: false,
      };
      setHistory((prev) => trimHistoryPreservingPinned([record, ...prev]));
      setActiveRecordId(record.id);
      showToast(`Decoded ${parsed.typeLabel}`);
    },
    [showToast, soundEnabled]
  );

  const processBlobUpload = useCallback(
    async (blob: Blob, source: ScanSource) => {
      const attemptId = ++uploadAttemptRef.current;
      setActiveTab('scanner');
      setInputMode('image');
      try {
        const { result, previewUrl, naturalWidth, naturalHeight } = await decodeImageFile(blob);
        if (uploadAttemptRef.current !== attemptId) {
          URL.revokeObjectURL(previewUrl);
          return;
        }
        if (result) {
          setUploadedImageSafely({
            previewUrl,
            naturalWidth,
            naturalHeight,
            location: result.location,
            decodedRaw: result.data,
            errorMessage: null,
          });
          recordDecodedPayload(result.data, source);
          if (typeof window !== 'undefined' && window.innerWidth < 1024) {
            window.setTimeout(() => {
              inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }, 120);
          }
        } else {
          setUploadedImageSafely({
            previewUrl,
            naturalWidth,
            naturalHeight,
            location: null,
            decodedRaw: null,
            errorMessage: 'No QR code detected in this image. Try cropping closer or improving contrast.',
          });
        }
      } catch (err) {
        if (uploadAttemptRef.current !== attemptId) {
          return;
        }
        setUploadedImageSafely({
          previewUrl: '',
          naturalWidth: 0,
          naturalHeight: 0,
          location: null,
          decodedRaw: null,
          errorMessage: err instanceof Error ? err.message : 'Unable to decode image file.',
        });
      }
    },
    [recordDecodedPayload, setUploadedImageSafely]
  );

  // Global clipboard paste support for images
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void processBlobUpload(blob, 'paste');
            break;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [processBlobUpload]);

  const triggerFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  // Keyboard shortcuts (Alt+1/2/3 tabs, Alt+D dark mode, Alt+U upload)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === '1') {
        e.preventDefault();
        setActiveTab('scanner');
      } else if (key === '2') {
        e.preventDefault();
        setActiveTab('history');
      } else if (key === '3') {
        e.preventDefault();
        setActiveTab('generator');
      } else if (key === 'd') {
        e.preventDefault();
        setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
      } else if (key === 'u') {
        e.preventDefault();
        triggerFilePicker();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [triggerFilePicker]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processBlobUpload(file, 'image');
  };

  const activeRecord = useMemo(
    () => history.find((item) => item.id === activeRecordId) ?? history[0] ?? null,
    [history, activeRecordId]
  );

  const recentScans = useMemo(() => history.slice(0, 5), [history]);

  const togglePin = useCallback((id: string) => {
    setHistory((prev) =>
      prev.map((item) => (item.id === id ? { ...item, pinned: !item.pinned } : item))
    );
  }, []);

  const deleteRecord = useCallback((id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
    setActiveRecordId((prevId) => (prevId === id ? null : prevId));
  }, []);

  const clearAllHistory = useCallback(() => {
    setHistory([]);
    setActiveRecordId(null);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#F5F5F4] dark:bg-[#141518] text-stone-900 dark:text-zinc-100 transition-colors duration-200">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void handleFileChange(e)}
        />

        {/* Three-Zone Top Bar */}
        <header className="bg-white/95 dark:bg-[#1E1F24]/95 backdrop-blur-md border-b border-stone-200 dark:border-zinc-800 md:sticky md:top-0 z-30 transition-colors">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-4 md:gap-8">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab('scanner');
              }}
              className="text-lg font-bold tracking-tight text-stone-900 dark:text-white whitespace-nowrap shrink-0"
            >
              Aperture QR
            </a>

            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-sm font-medium">
              {(
                [
                  ['scanner', 'Scanner'],
                  ['history', 'History'],
                  ['generator', 'Create QR'],
                ] as Array<[AppTab, string]>
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setActiveTab(tabId)}
                  className={`relative py-2 transition-colors whitespace-nowrap shrink-0 ${
                    activeTab === tabId
                      ? 'text-stone-900 dark:text-white font-semibold'
                      : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <span>{label}</span>
                  {activeTab === tabId && (
                    <motion.span
                      layoutId="top-nav-underline"
                      transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                      className="absolute left-0 right-0 -bottom-[1px] h-0.5 bg-[#FDB623]"
                    />
                  )}
                </button>
              ))}
            </nav>

            <div className="flex items-center shrink-0">
              <motion.button
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={triggerFilePicker}
                className="min-h-[40px] px-3.5 sm:px-4 py-2 bg-[#FDB623] hover:bg-[#F59E0B] text-zinc-950 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-xs"
              >
                <Upload className="w-4 h-4" />
                <span className="hidden sm:inline">Upload Image</span>
                <span className="sm:hidden">Upload</span>
              </motion.button>
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main id="top" className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 pt-5 pb-24 md:py-8 space-y-5 sm:space-y-6">
          {/* Workspace Toolbar with Dark/Light Theme Switch */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900 dark:text-white text-balance">
                {activeTab === 'scanner'
                  ? 'QR Code Scanner & Payload Inspector'
                  : activeTab === 'history'
                  ? 'Scan Log & Saved Payloads'
                  : 'QR Studio & Round-Trip Verifier'}
              </h1>
              <p className="text-sm text-stone-600 dark:text-zinc-400 mt-1">
                {activeTab === 'scanner'
                  ? 'Decode QR codes locally via live camera, image drop, or clipboard screenshot.'
                  : activeTab === 'history'
                  ? 'Search, pin, inspect, or export your locally stored QR scan records.'
                  : 'Generate high-contrast QR codes and verify them with the optical decoder.'}
              </p>
            </div>

            <div className="flex items-center gap-3 self-start sm:self-auto shrink-0">
              {activeTab === 'scanner' && history.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('history')}
                  className="text-sm font-medium text-amber-700 dark:text-[#FDB623] hover:underline whitespace-nowrap shrink-0"
                >
                  View all <span className="font-mono tabular-nums">{history.length}</span> scans
                </button>
              )}

              <div
                role="group"
                aria-label="Color theme"
                className="inline-flex items-center p-1 bg-stone-200/75 dark:bg-[#1E1F24] rounded-xl border border-stone-200 dark:border-zinc-800"
              >
                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  aria-label="Light mode"
                  className={`relative min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    theme === 'light'
                      ? 'text-zinc-950 font-semibold'
                      : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  {theme === 'light' && (
                    <motion.span
                      layoutId="theme-toggle-pill"
                      transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                      className="absolute inset-0 bg-[#FDB623] rounded-lg shadow-xs"
                    />
                  )}
                  <Sun className="w-3.5 h-3.5 relative z-10" />
                  <span className="relative z-10">Light</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  aria-label="Dark mode"
                  className={`relative min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    theme === 'dark'
                      ? 'text-zinc-950 font-semibold'
                      : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-white'
                  }`}
                >
                  {theme === 'dark' && (
                    <motion.span
                      layoutId="theme-toggle-pill"
                      transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                      className="absolute inset-0 bg-[#FDB623] rounded-lg shadow-xs"
                    />
                  )}
                  <Moon className="w-3.5 h-3.5 relative z-10" />
                  <span className="relative z-10">Dark</span>
                </button>
              </div>
            </div>
          </div>

          <AnimatePresence mode="wait">
            {activeTab === 'scanner' && (
              <motion.div
                key="tab-scanner"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="space-y-6"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                  <div className="lg:col-span-7 flex flex-col">
                    <ViewfinderDeck
                      mode={inputMode}
                      onModeChange={setInputMode}
                      soundEnabled={soundEnabled}
                      onToggleSound={() => setSoundEnabled((prev) => !prev)}
                      onDecoded={recordDecodedPayload}
                      uploadedImage={uploadedImage}
                      onUploadedImageChange={setUploadedImageSafely}
                      onTriggerFilePicker={triggerFilePicker}
                      hasActiveResult={Boolean(activeRecord)}
                      onJumpToResult={scrollToInspector}
                    />
                  </div>

                  <div ref={inspectorRef} className="lg:col-span-5 flex flex-col scroll-mt-4">
                    <PayloadInspector
                      record={activeRecord}
                      onCopiedNotice={showToast}
                      onOpenInGenerator={(raw) => {
                        setGeneratorSeed({ raw, nonce: Date.now() });
                        setActiveTab('generator');
                      }}
                    />
                  </div>
                </div>

                {/* Compact Recent Scans Strip */}
                {recentScans.length > 0 && (
                  <section className="bg-white dark:bg-[#1E1F24] border border-stone-200 dark:border-zinc-800 rounded-2xl overflow-hidden transition-colors shadow-xs">
                    <div className="px-5 py-3.5 border-b border-stone-200 dark:border-zinc-800 flex items-center justify-between gap-4">
                      <h2 className="text-sm font-semibold text-stone-900 dark:text-white">Recent Scans</h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('history')}
                        className="text-xs font-medium text-amber-700 dark:text-[#FDB623] hover:underline whitespace-nowrap shrink-0"
                      >
                        Open full history
                      </button>
                    </div>
                    <div className="divide-y divide-stone-100 dark:divide-zinc-800/80">
                      {recentScans.map((item) => {
                        const isActive = activeRecord?.id === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setActiveRecordId(item.id)}
                            className={`w-full px-5 py-3 text-left flex items-center justify-between gap-4 transition-colors ${
                              isActive
                                ? 'bg-amber-50/70 dark:bg-[#FDB623]/10'
                                : 'hover:bg-stone-50 dark:hover:bg-[#25272D]'
                            }`}
                          >
                            <div className="min-w-0 flex-1 flex items-center gap-3">
                              <QrCode className="w-4 h-4 text-amber-600 dark:text-[#FDB623] shrink-0" />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-zinc-400">
                                  <span className="font-medium text-stone-700 dark:text-zinc-300">
                                    {item.parsed.typeLabel}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="capitalize">{item.source}</span>
                                </div>
                                <p className="text-sm font-medium text-stone-900 dark:text-zinc-100 truncate mt-0.5">
                                  {item.parsed.summary}
                                </p>
                              </div>
                            </div>
                            <span className="text-xs font-mono tabular-nums text-stone-500 dark:text-zinc-400 whitespace-nowrap shrink-0">
                              {new Date(item.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}
              </motion.div>
            )}

            {activeTab === 'history' && (
              <motion.div
                key="tab-history"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                <HistoryView
                  records={history}
                  activeRecordId={activeRecord?.id ?? null}
                  onSelectRecord={(rec) => setActiveRecordId(rec.id)}
                  onTogglePin={togglePin}
                  onDeleteRecord={deleteRecord}
                  onClearAll={clearAllHistory}
                  onSwitchToScanner={() => setActiveTab('scanner')}
                  onCopiedNotice={showToast}
                />
              </motion.div>
            )}

            {activeTab === 'generator' && (
              <motion.div
                key="tab-generator"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                <GeneratorView
                  initialSeed={generatorSeed}
                  onTestInScanner={(blob) => void processBlobUpload(blob, 'sample')}
                  onNotice={showToast}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        <footer className="hidden md:block border-t border-stone-200 dark:border-zinc-800 bg-white dark:bg-[#1E1F24] mt-auto transition-colors">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-stone-500 dark:text-zinc-400">
            <span>Aperture QR · On-device optical decoding</span>
            <span>Shortcuts: Ctrl+V paste image · Alt+D toggle theme · Alt+1/2/3 switch view</span>
          </div>
        </footer>

        {/* Mobile Floating Dock with Elevated Circular Amber Scan Button (Matches Screens 2 & 3) */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#1E1F24]/95 backdrop-blur-md border-t border-stone-200 dark:border-zinc-800 pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-3 h-14 items-center">
            <button
              type="button"
              onClick={() => setActiveTab('generator')}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                activeTab === 'generator'
                  ? 'text-amber-700 dark:text-[#FDB623]'
                  : 'text-stone-500 dark:text-zinc-400'
              }`}
            >
              <QrCode className="w-5 h-5" />
              <span>Generate</span>
            </button>

            <div className="flex items-center justify-center">
              <motion.button
                whileTap={{ scale: 0.92 }}
                type="button"
                onClick={() => setActiveTab('scanner')}
                aria-label="Open Scanner"
                className={`-mt-6 w-14 h-14 rounded-full flex items-center justify-center transition-all border-4 border-[#F5F5F4] dark:border-[#141518] ${
                  activeTab === 'scanner'
                    ? 'bg-[#FDB623] text-zinc-950 shadow-[0_6px_24px_rgba(253,182,35,0.45)]'
                    : 'bg-stone-800 dark:bg-[#2B2D35] text-white hover:bg-[#FDB623] hover:text-zinc-950 shadow-md'
                }`}
              >
                <ScanLine className="w-6 h-6" />
              </motion.button>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                activeTab === 'history'
                  ? 'text-amber-700 dark:text-[#FDB623]'
                  : 'text-stone-500 dark:text-zinc-400'
              }`}
            >
              <History className="w-5 h-5" />
              <span>History</span>
            </button>
          </div>
        </nav>

        {/* Live Animated Toast */}
        <AnimatePresence>
          {toastMessage && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              className="fixed bottom-20 md:bottom-5 left-4 right-4 md:left-auto md:right-5 z-50 bg-zinc-900 dark:bg-[#25272D] text-white border border-zinc-700 rounded-xl px-4 py-2.5 shadow-lg flex items-center justify-between md:justify-start gap-2.5 text-sm font-medium"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Check className="w-4 h-4 text-[#FDB623] shrink-0" />
                <span className="truncate">{toastMessage}</span>
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setToastMessage(null)}
                className="ml-1 min-h-[32px] min-w-[32px] inline-flex items-center justify-center text-zinc-400 hover:text-white transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
