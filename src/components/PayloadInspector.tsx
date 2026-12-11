import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  QrCode,
  ShieldCheck,
  User,
  Wifi,
} from 'lucide-react';
import { ScanRecord } from '../types/qr';
import { buildIcsDownload, buildVcfDownload, sanitizeExternalUrl } from '../utils/qrParser';

interface PayloadInspectorProps {
  record: ScanRecord | null;
  onOpenInGenerator: (raw: string) => void;
  onCopiedNotice?: (label: string) => void;
}

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const PayloadInspector: React.FC<PayloadInspectorProps> = ({
  record,
  onOpenInGenerator,
  onCopiedNotice,
}) => {
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [showWifiPassword, setShowWifiPassword] = useState(false);

  const copyValue = async (key: string, value: string, label = 'Copied to clipboard') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      onCopiedNotice?.(label);
      setTimeout(() => {
        setCopiedField((prev) => (prev === key ? null : prev));
      }, 1600);
    } catch {
      // Clipboard fallback unavailable
    }
  };

  if (!record) {
    return (
      <aside className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between transition-colors">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-2">Decoded Payload</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Scan a QR code with your camera, drop an image file, or paste a screenshot from your clipboard. Parsed links, Wi-Fi credentials, contacts, and raw text will appear here.
          </p>
        </div>

        <div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Supported QR formats</p>
          <div className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-sm text-slate-700 dark:text-slate-300">
            <span className="inline-flex items-center gap-2">
              <ExternalLink className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
              <span>Website URLs</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <Wifi className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
              <span>Wi-Fi Access</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <User className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
              <span>vCard Contacts</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
              <span>2FA / OTP Keys</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
              <span>Calendar Events</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <MapPin className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
              <span>Geo & JSON</span>
            </span>
          </div>
        </div>
      </aside>
    );
  }

  const { parsed } = record;
  const timeFormatted = new Date(record.timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const sourceLabel =
    record.source === 'camera'
      ? 'Live Camera'
      : record.source === 'paste'
      ? 'Clipboard Paste'
      : record.source === 'sample'
      ? 'Sample Verification'
      : 'Image File';

  return (
    <aside className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col justify-between overflow-hidden transition-colors">
      <AnimatePresence mode="wait">
        <motion.div
          key={record.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="p-5 sm:p-6 space-y-5"
        >
          {/* Quiet unboxed metadata header */}
          <div>
            <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400 mb-1.5">
              <span className="font-semibold text-blue-700 dark:text-blue-400">{parsed.typeLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{sourceLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{timeFormatted}</span>
            </div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white break-words leading-snug">
              {parsed.summary}
            </h2>
          </div>

          {/* Structured Type-Specific Details */}
          {parsed.kind === 'url' && parsed.url && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              {parsed.url.isUnsafeScheme ? (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200 text-sm">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-semibold">Potentially unsafe script scheme blocked</p>
                    <p className="text-xs mt-0.5 text-red-700 dark:text-red-300">
                      This QR contains a <span className="font-mono">{parsed.url.protocol}</span> payload and cannot be opened directly.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-slate-500 dark:text-slate-400">Host</span>
                    <span className="font-mono text-slate-900 dark:text-slate-100 truncate">
                      {parsed.url.hostname}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-slate-500 dark:text-slate-400">Transport</span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-medium ${
                        parsed.url.isHttps
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {parsed.url.isHttps ? (
                        <>
                          <ShieldCheck className="w-4 h-4" />
                          <span>HTTPS Encrypted</span>
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-4 h-4" />
                          <span>Unencrypted HTTP</span>
                        </>
                      )}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {parsed.kind === 'wifi' && parsed.wifi && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-500 dark:text-slate-400">Network (SSID)</span>
                <span className="font-semibold text-slate-900 dark:text-white font-mono">
                  {parsed.wifi.ssid}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-500 dark:text-slate-400">Security</span>
                <span className="text-slate-900 dark:text-slate-100 font-medium">
                  {parsed.wifi.encryption === 'nopass' ? 'Open (No Password)' : parsed.wifi.encryption}
                  {parsed.wifi.hidden ? ' · Hidden' : ''}
                </span>
              </div>
              {parsed.wifi.password && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Password</span>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-slate-900 dark:text-slate-100 truncate">
                      {showWifiPassword ? parsed.wifi.password : '••••••••••••'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowWifiPassword((prev) => !prev)}
                      aria-label={showWifiPassword ? 'Hide Wi-Fi password' : 'Show Wi-Fi password'}
                      className="min-h-[32px] min-w-[32px] px-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center justify-center"
                    >
                      {showWifiPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void copyValue('wifi-pass', parsed.wifi!.password, 'Wi-Fi password copied')
                      }
                      className="min-h-[32px] px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      {copiedField === 'wifi-pass' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {parsed.kind === 'vcard' && parsed.vcard && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-sm">
              {parsed.vcard.title && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Role</span>
                  <span className="text-slate-900 dark:text-slate-100 text-right">{parsed.vcard.title}</span>
                </div>
              )}
              {parsed.vcard.organization && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Organization</span>
                  <span className="text-slate-900 dark:text-slate-100 text-right">
                    {parsed.vcard.organization}
                  </span>
                </div>
              )}
              {parsed.vcard.phone && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Phone</span>
                  <a
                    href={`tel:${parsed.vcard.phone}`}
                    className="font-mono text-blue-700 dark:text-blue-400 hover:underline text-right"
                  >
                    {parsed.vcard.phone}
                  </a>
                </div>
              )}
              {parsed.vcard.email && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Email</span>
                  <a
                    href={`mailto:${parsed.vcard.email}`}
                    className="font-mono text-blue-700 dark:text-blue-400 hover:underline truncate text-right"
                  >
                    {parsed.vcard.email}
                  </a>
                </div>
              )}
              {parsed.vcard.url && sanitizeExternalUrl(parsed.vcard.url) && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Website</span>
                  <a
                    href={sanitizeExternalUrl(parsed.vcard.url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-700 dark:text-blue-400 hover:underline truncate text-right"
                  >
                    {parsed.vcard.url}
                  </a>
                </div>
              )}
              {parsed.vcard.address && (
                <div className="flex items-start justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Address</span>
                  <span className="text-slate-900 dark:text-slate-100 text-right">{parsed.vcard.address}</span>
                </div>
              )}
            </div>
          )}

          {parsed.kind === 'email' && parsed.email && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-500 dark:text-slate-400">Recipient</span>
                <span className="font-mono text-slate-900 dark:text-slate-100 truncate">{parsed.email.to}</span>
              </div>
              {parsed.email.subject && (
                <div className="flex items-start justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Subject</span>
                  <span className="text-slate-900 dark:text-slate-100 text-right">{parsed.email.subject}</span>
                </div>
              )}
              {parsed.email.body && (
                <div className="flex items-start justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Message</span>
                  <span className="text-slate-700 dark:text-slate-300 text-right">{parsed.email.body}</span>
                </div>
              )}
            </div>
          )}

          {parsed.kind === 'sms' && parsed.sms && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-500 dark:text-slate-400">Number</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">{parsed.sms.number}</span>
              </div>
              {parsed.sms.message && (
                <div className="flex items-start justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Message</span>
                  <span className="text-slate-700 dark:text-slate-300 text-right">{parsed.sms.message}</span>
                </div>
              )}
            </div>
          )}

          {parsed.kind === 'geo' && parsed.geo && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-500 dark:text-slate-400">Latitude</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {parsed.geo.latitude}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-500 dark:text-slate-400">Longitude</span>
                <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {parsed.geo.longitude}
                </span>
              </div>
            </div>
          )}

          {parsed.kind === 'event' && parsed.event && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-sm">
              {parsed.event.start && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Starts</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {parsed.event.start}
                  </span>
                </div>
              )}
              {parsed.event.end && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Ends</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {parsed.event.end}
                  </span>
                </div>
              )}
              {parsed.event.location && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Location</span>
                  <span className="text-slate-900 dark:text-slate-100 text-right">
                    {parsed.event.location}
                  </span>
                </div>
              )}
            </div>
          )}

          {parsed.kind === 'otp' && parsed.otp && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-sm">
              {parsed.otp.issuer && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Issuer</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">{parsed.otp.issuer}</span>
                </div>
              )}
              {parsed.otp.account && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500 dark:text-slate-400">Account</span>
                  <span className="font-mono text-slate-900 dark:text-slate-100 truncate">
                    {parsed.otp.account}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-4">
                <span className="text-slate-500 dark:text-slate-400">Parameters</span>
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {parsed.otp.type.toUpperCase()} · {parsed.otp.digits} digits · {parsed.otp.algorithm}
                </span>
              </div>
            </div>
          )}

          {/* Raw Payload Box */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Raw Payload · <span className="font-mono tabular-nums">{parsed.byteLength}</span> bytes
              </span>
              <button
                type="button"
                onClick={() => void copyValue('raw', parsed.formattedJson ?? parsed.raw)}
                className="min-h-[30px] px-2.5 py-1 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {copiedField === 'raw' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Raw</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-3.5 bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-lg text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-all max-h-48 overflow-y-auto leading-relaxed">
              {parsed.formattedJson ?? parsed.raw}
            </pre>
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Primary Action Footer */}
      <div className="px-5 sm:px-6 py-4 bg-slate-50 dark:bg-slate-900/70 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2.5">
        {parsed.kind === 'url' && parsed.url?.safeHref && (
          <a
            href={parsed.url.safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Open Link</span>
          </a>
        )}

        {parsed.kind === 'vcard' && parsed.vcard && (
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={() => {
              const safeName = (parsed.vcard!.fullName || 'contact')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-');
              downloadTextFile(`${safeName}.vcf`, buildVcfDownload(parsed.vcard!, parsed.raw), 'text/vcard');
            }}
            className="min-h-[40px] px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Download .vcf</span>
          </motion.button>
        )}

        {parsed.kind === 'event' && (
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={() => downloadTextFile('event.ics', buildIcsDownload(parsed.raw), 'text/calendar')}
            className="min-h-[40px] px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Download .ics</span>
          </motion.button>
        )}

        {parsed.kind === 'email' && parsed.email?.to && (
          <a
            href={`mailto:${encodeURIComponent(parsed.email.to)}${
              parsed.email.subject ? `?subject=${encodeURIComponent(parsed.email.subject)}` : ''
            }`}
            className="min-h-[40px] px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Mail className="w-4 h-4" />
            <span>Compose Email</span>
          </a>
        )}

        {parsed.kind === 'phone' && (
          <a
            href={`tel:${parsed.summary}`}
            className="min-h-[40px] px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Phone className="w-4 h-4" />
            <span>Call Number</span>
          </a>
        )}

        {parsed.kind === 'sms' && parsed.sms && (
          <a
            href={`sms:${parsed.sms.number}`}
            className="min-h-[40px] px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Send SMS</span>
          </a>
        )}

        {parsed.kind === 'geo' && parsed.geo && (
          <a
            href={`https://maps.google.com/?q=${encodeURIComponent(
              `${parsed.geo.latitude},${parsed.geo.longitude}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <MapPin className="w-4 h-4" />
            <span>View Coordinates</span>
          </a>
        )}

        <motion.button
          whileTap={{ scale: 0.97 }}
          type="button"
          onClick={() => void copyValue('primary', parsed.raw)}
          className="min-h-[40px] px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          {copiedField === 'primary' ? (
            <>
              <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" />
              <span>Copy Text</span>
            </>
          )}
        </motion.button>

        <motion.button
          whileTap={{ scale: 0.97 }}
          type="button"
          onClick={() => onOpenInGenerator(parsed.raw)}
          className="min-h-[40px] px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <QrCode className="w-4 h-4" />
          <span>Recreate QR</span>
        </motion.button>
      </div>
    </aside>
  );
};
