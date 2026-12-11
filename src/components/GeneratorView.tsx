import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ScanLine } from 'lucide-react';
import { renderQrPayloadToBlob } from '../utils/qrDecoder';

type GeneratorKind = 'text' | 'wifi' | 'vcard';
type ErrorCorrection = 'L' | 'M' | 'Q' | 'H';

interface ColorPreset {
  id: string;
  label: string;
  dark: string;
  light: string;
}

const COLOR_PRESETS: ColorPreset[] = [
  { id: 'carbon', label: 'Carbon Ink', dark: '#0F172A', light: '#FFFFFF' },
  { id: 'cobalt', label: 'Cobalt Ink', dark: '#1D4ED8', light: '#FFFFFF' },
  { id: 'forest', label: 'Forest Slate', dark: '#14532D', light: '#FFFFFF' },
  { id: 'inverted', label: 'Inverted Dark', dark: '#F8FAFC', light: '#0F172A' },
];

interface GeneratorViewProps {
  initialPayload?: string;
  onTestInScanner: (blob: Blob) => void;
}

export const GeneratorView: React.FC<GeneratorViewProps> = ({
  initialPayload,
  onTestInScanner,
}) => {
  const [kind, setKind] = useState<GeneratorKind>('text');
  const [textValue, setTextValue] = useState(initialPayload || 'https://aperture-qr.example');

  // Wi-Fi fields
  const [wifiSsid, setWifiSsid] = useState('StudioGuest');
  const [wifiPass, setWifiPass] = useState('');
  const [wifiEnc, setWifiEnc] = useState<'WPA' | 'WEP' | 'nopass'>('WPA');
  const [wifiHidden, setWifiHidden] = useState(false);

  // vCard fields
  const [vcName, setVcName] = useState('Alex Mercer');
  const [vcOrg, setVcOrg] = useState('');
  const [vcPhone, setVcPhone] = useState('');
  const [vcEmail, setVcEmail] = useState('');
  const [vcUrl, setVcUrl] = useState('');

  const [ecLevel, setEcLevel] = useState<ErrorCorrection>('M');
  const [presetId, setPresetId] = useState<string>('carbon');
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const [copiedImg, setCopiedImg] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (initialPayload) {
      setKind('text');
      setTextValue(initialPayload);
    }
  }, [initialPayload]);

  const activePreset = useMemo(
    () => COLOR_PRESETS.find((p) => p.id === presetId) ?? COLOR_PRESETS[0],
    [presetId]
  );

  const compiledPayload = useMemo(() => {
    if (kind === 'text') return textValue;
    if (kind === 'wifi') {
      const esc = (s: string) => s.replace(/([\\;,":])/g, '\\$1');
      return `WIFI:T:${wifiEnc};S:${esc(wifiSsid)};P:${wifiEnc === 'nopass' ? '' : esc(wifiPass)};H:${wifiHidden ? 'true' : 'false'};;`;
    }
    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${vcName.trim() || 'Contact'}`,
      vcOrg.trim() ? `ORG:${vcOrg.trim()}` : '',
      vcPhone.trim() ? `TEL:${vcPhone.trim()}` : '',
      vcEmail.trim() ? `EMAIL:${vcEmail.trim()}` : '',
      vcUrl.trim() ? `URL:${vcUrl.trim()}` : '',
      'END:VCARD',
    ].filter(Boolean);
    return lines.join('\n');
  }, [kind, textValue, wifiEnc, wifiSsid, wifiPass, wifiHidden, vcName, vcOrg, vcPhone, vcEmail, vcUrl]);

  useEffect(() => {
    let cancelled = false;
    const payload = compiledPayload.trim();
    if (!payload) {
      setSvgMarkup('');
      setRenderError('Enter content on the left to generate a QR matrix.');
      return;
    }

    const render = async () => {
      try {
        setRenderError(null);
        const svg = await QRCode.toString(payload, {
          type: 'svg',
          margin: 2,
          errorCorrectionLevel: ecLevel,
          color: {
            dark: activePreset.dark,
            light: activePreset.light,
          },
        });
        if (!cancelled) setSvgMarkup(svg);

        if (canvasRef.current) {
          await QRCode.toCanvas(canvasRef.current, payload, {
            width: 512,
            margin: 3,
            errorCorrectionLevel: ecLevel,
            color: {
              dark: activePreset.dark,
              light: activePreset.light,
            },
          });
        }
      } catch (err) {
        if (!cancelled) {
          setRenderError(err instanceof Error ? err.message : 'Payload exceeds QR capacity.');
          setSvgMarkup('');
        }
      }
    };

    void render();
    return () => {
      cancelled = true;
    };
  }, [compiledPayload, ecLevel, activePreset]);

  const downloadPng = () => {
    if (!canvasRef.current) return;
    const url = canvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aperture-qr.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const downloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aperture-qr.svg';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const copyPngToClipboard = async () => {
    if (!canvasRef.current) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvasRef.current!.toBlob(resolve, 'image/png')
      );
      if (!blob) return;
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopiedImg(true);
      setTimeout(() => setCopiedImg(false), 1600);
    } catch {
      // ClipboardItem write may be unsupported in some browsers
    }
  };

  const handleTestInScanner = async () => {
    if (!compiledPayload.trim()) return;
    const blob = await renderQrPayloadToBlob(compiledPayload);
    onTestInScanner(blob);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Configuration Panel */}
      <section className="lg:col-span-7 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-6 transition-colors">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-semibold text-slate-900 dark:text-white">QR Code Studio</h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Compose structured QR codes and verify them against the optical decoder.
              </p>
            </div>

            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  ['text', 'URL / Text'],
                  ['wifi', 'Wi-Fi'],
                  ['vcard', 'Contact'],
                ] as Array<[GeneratorKind, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setKind(id)}
                  className={`relative min-h-[34px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    kind === id
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {kind === id && (
                    <motion.span
                      layoutId="generator-kind-pill"
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute inset-0 bg-white dark:bg-slate-700 rounded-md shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              ))}
            </div>
          </div>

          {kind === 'text' && (
            <div>
              <label
                htmlFor="qr-text-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                URL or Text Content
              </label>
              <textarea
                id="qr-text-input"
                rows={4}
                value={textValue}
                onChange={(e) => setTextValue(e.target.value)}
                placeholder="https://example.com or any text…"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-mono text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>
          )}

          {kind === 'wifi' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="wifi-ssid"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Network Name (SSID)
                </label>
                <input
                  id="wifi-ssid"
                  type="text"
                  value={wifiSsid}
                  onChange={(e) => setWifiSsid(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                />
              </div>
              <div>
                <label
                  htmlFor="wifi-enc"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Security Protocol
                </label>
                <select
                  id="wifi-enc"
                  value={wifiEnc}
                  onChange={(e) => setWifiEnc(e.target.value as 'WPA' | 'WEP' | 'nopass')}
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <option value="WPA">WPA / WPA2 / WPA3</option>
                  <option value="WEP">WEP</option>
                  <option value="nopass">Open (No Password)</option>
                </select>
              </div>
              {wifiEnc !== 'nopass' && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="wifi-pass"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Password
                  </label>
                  <input
                    id="wifi-pass"
                    type="text"
                    value={wifiPass}
                    onChange={(e) => setWifiPass(e.target.value)}
                    placeholder="Enter network passphrase"
                    className="w-full min-h-[40px] px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-mono text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  />
                </div>
              )}
              <label className="sm:col-span-2 inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wifiHidden}
                  onChange={(e) => setWifiHidden(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
                />
                <span>Hidden SSID broadcast</span>
              </label>
            </div>
          )}

          {kind === 'vcard' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="vc-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Full Name
                </label>
                <input
                  id="vc-name"
                  type="text"
                  value={vcName}
                  onChange={(e) => setVcName(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                />
              </div>
              <div>
                <label
                  htmlFor="vc-org"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Organization
                </label>
                <input
                  id="vc-org"
                  type="text"
                  value={vcOrg}
                  onChange={(e) => setVcOrg(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                />
              </div>
              <div>
                <label
                  htmlFor="vc-phone"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Phone
                </label>
                <input
                  id="vc-phone"
                  type="tel"
                  value={vcPhone}
                  onChange={(e) => setVcPhone(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-mono text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                />
              </div>
              <div>
                <label
                  htmlFor="vc-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Email
                </label>
                <input
                  id="vc-email"
                  type="email"
                  value={vcEmail}
                  onChange={(e) => setVcEmail(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-mono text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                />
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="vc-url"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Website
                </label>
                <input
                  id="vc-url"
                  type="url"
                  value={vcUrl}
                  onChange={(e) => setVcUrl(e.target.value)}
                  placeholder="https://"
                  className="w-full min-h-[40px] px-3 py-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-mono text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                />
              </div>
            </div>
          )}
        </div>

        {/* Encoding Options */}
        <div className="pt-5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Error Correction
            </span>
            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['L', 'M', 'Q', 'H'] as ErrorCorrection[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setEcLevel(lvl)}
                  className={`min-h-[34px] px-3 py-1 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    ecLevel === lvl
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Contrast Ink
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setPresetId(preset.id)}
                  className={`min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-md border transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    presetId === preset.id
                      ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-xs border border-slate-300 dark:border-slate-600 shrink-0"
                    style={{ backgroundColor: preset.dark }}
                  />
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Preview & Export Panel */}
      <aside className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col justify-between overflow-hidden transition-colors">
        <div className="p-6 flex-1 flex flex-col items-center justify-center">
          <canvas ref={canvasRef} className="hidden" />
          {renderError ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 text-center max-w-xs">{renderError}</p>
          ) : svgMarkup ? (
            <motion.div
              key={`${ecLevel}-${presetId}-${kind}`}
              initial={{ opacity: 0.7, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col items-center gap-4 w-full"
            >
              <div
                className="w-60 h-60 sm:w-64 sm:h-64 p-4 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center"
                style={{ backgroundColor: activePreset.light }}
              >
                <img
                  src={`data:image/svg+xml;utf8,${encodeURIComponent(svgMarkup)}`}
                  alt="Generated QR code matrix"
                  className="w-full h-full object-contain"
                />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                ECC {ecLevel} · {new TextEncoder().encode(compiledPayload).length} bytes
              </p>
            </motion.div>
          ) : null}
        </div>

        <div className="px-5 py-4 bg-slate-50 dark:bg-slate-900/70 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2.5">
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            disabled={!svgMarkup}
            onClick={downloadPng}
            className="min-h-[40px] px-4 py-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>PNG</span>
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            disabled={!svgMarkup}
            onClick={downloadSvg}
            className="min-h-[40px] px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>SVG</span>
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            disabled={!svgMarkup}
            onClick={() => void copyPngToClipboard()}
            className="min-h-[40px] px-3.5 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {copiedImg ? (
              <>
                <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Copy Image</span>
              </>
            )}
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            disabled={!svgMarkup}
            onClick={() => void handleTestInScanner()}
            className="min-h-[40px] px-3.5 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ScanLine className="w-4 h-4" />
            <span>Test in Scanner</span>
          </motion.button>
        </div>
      </aside>
    </div>
  );
};
