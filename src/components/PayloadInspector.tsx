import React, { useEffect, useState } from 'react';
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
import { copyTextToClipboard } from '../utils/clipboard';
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

  useEffect(() => {
    setShowWifiPassword(false);
    setCopiedField(null);
  }, [record?.id]);

  const copyValue = async (key: string, value: string, label = 'Copied to clipboard') => {
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedField(key);
      onCopiedNotice?.(label);
      setTimeout(() => {
        setCopiedField((prev) => (prev === key ? null : prev));
      }, 1600);
    } else {
      onCopiedNotice?.('Clipboard access blocked by browser');
    }
  };

  if (!record) {
    return (
      <aside className="bg-white dark:bg-[#1E1F24] border border-stone-200 dark:border-zinc-800 rounded-2xl p-6 flex flex-col justify-between transition-colors shadow-xs">
        <div>
          <h2 className="text-base font-semibold text-stone-900 dark:text-white mb-2">Decoded Payload</h2>
          <p className="text-sm text-stone-600 dark:text-zinc-400 leading-relaxed">
            Scan a QR code with your camera, drop an image file, or paste a screenshot from your clipboard. Parsed links, Wi-Fi credentials, contacts, and raw text will appear here.
          </p>
        </div>

        <div className="mt-8 pt-6 border-t border-stone-100 dark:border-zinc-800 space-y-3">
          <p className="text-xs font-medium text-stone-500 dark:text-zinc-400">Supported QR formats</p>
          <div className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-sm text-stone-700 dark:text-zinc-300">
            <span className="inline-flex items-center gap-2">
              <ExternalLink className="w-4 h-4 text-amber-600 dark:text-[#FDB623] shrink-0" />
              <span>Website URLs</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <Wifi className="w-4 h-4 text-amber-600 dark:text-[#FDB623] shrink-0" />
              <span>Wi-Fi Access</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <User className="w-4 h-4 text-amber-600 dark:text-[#FDB623] shrink-0" />
              <span>vCard Contacts</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-600 dark:text-[#FDB623] shrink-0" />
              <span>2FA / OTP Keys</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <Calendar className="w-4 h-4 text-amber-600 dark:text-[#FDB623] shrink-0" />
              <span>Calendar Events</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <MapPin className="w-4 h-4 text-amber-600 dark:text-[#FDB623] shrink-0" />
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
    <aside className="bg-white dark:bg-[#1E1F24] border border-stone-200 dark:border-zinc-800 rounded-2xl flex flex-col justify-between overflow-hidden transition-colors shadow-xs">
      <AnimatePresence mode="wait">
        <motion.div
          key={record.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          className="p-5 sm:p-6 space-y-5"
        >
          {/* Quiet unboxed metadata header */}
          <div>
            <div className="flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-zinc-400 mb-1.5">
              <span className="font-semibold text-amber-700 dark:text-[#FDB623]">{parsed.typeLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{sourceLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{timeFormatted}</span>
            </div>
            <h2 className="text-lg font-semibold text-stone-900 dark:text-white break-words leading-snug">
              {parsed.summary}
            </h2>
          </div>

          {/* Structured Type-Specific Details */}
          {parsed.kind === 'url' && parsed.url && (
            <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 space-y-3">
              {parsed.url.isUnsafeScheme ? (
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200 text-sm">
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
                    <span className="text-stone-500 dark:text-zinc-400">Host</span>
                    <span className="font-mono text-stone-900 dark:text-zinc-100 truncate">
                      {parsed.url.hostname}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-stone-500 dark:text-zinc-400">Transport</span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-medium ${
                        parsed.url.isHttps
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-[#FDB623]'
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
            <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-stone-500 dark:text-zinc-400">Network (SSID)</span>
                <span className="font-semibold text-stone-900 dark:text-white font-mono">
                  {parsed.wifi.ssid}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-stone-500 dark:text-zinc-400">Security</span>
                <span className="text-stone-900 dark:text-zinc-100 font-medium">
                  {parsed.wifi.encryption === 'nopass' ? 'Open (No Password)' : parsed.wifi.encryption}
                  {parsed.wifi.hidden ? ' · Hidden' : ''}
                </span>
              </div>
              {parsed.wifi.password && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-stone-500 dark:text-zinc-400 shrink-0">Password</span>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-stone-900 dark:text-zinc-100 truncate">
                      {showWifiPassword ? parsed.wifi.password : '••••••••••••'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowWifiPassword((prev) => !prev)}
                      aria-label={showWifiPassword ? 'Hide Wi-Fi password' : 'Show Wi-Fi password'}
                      className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] px-2 rounded-lg border border-stone-200 dark:border-zinc-700 text-stone-600 dark:text-zinc-300 hover:text-stone-900 dark:hover:text-white inline-flex items-center justify-center"
                    >
                      {showWifiPassword ? (
                        <EyeOff className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      ) : (
                        <Eye className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void copyValue('wifi-pass', parsed.wifi!.password, 'Wi-Fi password copied')
                      }
                      className="min-h-[44px] sm:min-h-[32px] px-3 sm:px-2.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-xs font-medium text-stone-700 dark:text-zinc-200 hover:bg-stone-50 dark:hover:bg-[#272930] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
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
            <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 space-y-2.5 text-sm">
              {parsed.vcard.title && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400">Role</span>
                  <span className="text-stone-900 dark:text-zinc-100 text-right">{parsed.vcard.title}</span>
                </div>
              )}
              {parsed.vcard.organization && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400">Organization</span>
                  <span className="text-stone-900 dark:text-zinc-100 text-right">
                    {parsed.vcard.organization}
                  </span>
                </div>
              )}
              {parsed.vcard.phone && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400">Phone</span>
                  <a
                    href={`tel:${parsed.vcard.phone.replace(/[^\d+*#() .-]/g, '')}`}
                    className="font-mono text-amber-700 dark:text-[#FDB623] hover:underline text-right"
                  >
                    {parsed.vcard.phone}
                  </a>
                </div>
              )}
              {parsed.vcard.email && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400">Email</span>
                  <a
                    href={`mailto:${parsed.vcard.email.replace(/[\r\n?#]/g, '')}`}
                    className="font-mono text-amber-700 dark:text-[#FDB623] hover:underline truncate text-right"
                  >
                    {parsed.vcard.email}
                  </a>
                </div>
              )}
              {parsed.vcard.url && sanitizeExternalUrl(parsed.vcard.url) && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400">Website</span>
                  <a
                    href={sanitizeExternalUrl(parsed.vcard.url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-amber-700 dark:text-[#FDB623] hover:underline truncate text-right"
                  >
                    {parsed.vcard.url}
                  </a>
                </div>
              )}
              {parsed.vcard.address && (
                <div className="flex items-start justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400 shrink-0">Address</span>
                  <span className="text-stone-900 dark:text-zinc-100 text-right">{parsed.vcard.address}</span>
                </div>
              )}
            </div>
          )}

          {parsed.kind === 'email' && parsed.email && (
            <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-stone-500 dark:text-zinc-400">Recipient</span>
                <span className="font-mono text-stone-900 dark:text-zinc-100 truncate">{parsed.email.to}</span>
              </div>
              {parsed.email.subject && (
                <div className="flex items-start justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400 shrink-0">Subject</span>
                  <span className="text-stone-900 dark:text-zinc-100 text-right">{parsed.email.subject}</span>
                </div>
              )}
              {parsed.email.body && (
                <div className="flex items-start justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400 shrink-0">Message</span>
                  <span className="text-stone-700 dark:text-zinc-300 text-right">{parsed.email.body}</span>
                </div>
              )}
            </div>
          )}

          {parsed.kind === 'sms' && parsed.sms && (
            <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-stone-500 dark:text-zinc-400">Number</span>
                <span className="font-mono text-stone-900 dark:text-zinc-100">{parsed.sms.number}</span>
              </div>
              {parsed.sms.message && (
                <div className="flex items-start justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400 shrink-0">Message</span>
                  <span className="text-stone-700 dark:text-zinc-300 text-right">{parsed.sms.message}</span>
                </div>
              )}
            </div>
          )}

          {parsed.kind === 'geo' && parsed.geo && (
            <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-stone-500 dark:text-zinc-400">Latitude</span>
                <span className="font-mono tabular-nums text-stone-900 dark:text-zinc-100">
                  {parsed.geo.latitude}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-stone-500 dark:text-zinc-400">Longitude</span>
                <span className="font-mono tabular-nums text-stone-900 dark:text-zinc-100">
                  {parsed.geo.longitude}
                </span>
              </div>
              {parsed.geo.query && (
                <div className="flex items-start justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400 shrink-0">Label</span>
                  <span className="text-stone-900 dark:text-zinc-100 text-right">{parsed.geo.query}</span>
                </div>
              )}
            </div>
          )}

          {parsed.kind === 'event' && parsed.event && (
            <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 space-y-2.5 text-sm">
              {parsed.event.start && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400">Starts</span>
                  <span className="font-mono tabular-nums text-stone-900 dark:text-zinc-100">
                    {parsed.event.start}
                  </span>
                </div>
              )}
              {parsed.event.end && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400">Ends</span>
                  <span className="font-mono tabular-nums text-stone-900 dark:text-zinc-100">
                    {parsed.event.end}
                  </span>
                </div>
              )}
              {parsed.event.location && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400">Location</span>
                  <span className="text-stone-900 dark:text-zinc-100 text-right">
                    {parsed.event.location}
                  </span>
                </div>
              )}
            </div>
          )}

          {parsed.kind === 'otp' && parsed.otp && (
            <div className="pt-4 border-t border-stone-100 dark:border-zinc-800 space-y-2.5 text-sm">
              {parsed.otp.issuer && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400">Issuer</span>
                  <span className="font-medium text-stone-900 dark:text-zinc-100">{parsed.otp.issuer}</span>
                </div>
              )}
              {parsed.otp.account && (
                <div className="flex items-center justify-between gap-4">
                  <span className="text-stone-500 dark:text-zinc-400">Account</span>
                  <span className="font-mono text-stone-900 dark:text-zinc-100 truncate">
                    {parsed.otp.account}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-4">
                <span className="text-stone-500 dark:text-zinc-400">Parameters</span>
                <span className="font-mono tabular-nums text-stone-700 dark:text-zinc-300">
                  {parsed.otp.type.toUpperCase()} · {parsed.otp.digits} digits · {parsed.otp.algorithm}
                </span>
              </div>
            </div>
          )}

          {/* Raw Payload Box */}
          <div className="pt-4 border-t border-stone-100 dark:border-zinc-800">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">
                Raw Payload · <span className="font-mono tabular-nums">{parsed.byteLength}</span> bytes
              </span>
              <button
                type="button"
                onClick={() => void copyValue('raw', parsed.formattedJson ?? parsed.raw)}
                className="min-h-[40px] sm:min-h-[30px] px-3 sm:px-2.5 py-1 rounded-lg text-xs font-medium text-stone-700 dark:text-zinc-200 hover:bg-stone-100 dark:hover:bg-[#272930] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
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
            <pre className="p-3.5 bg-stone-50 dark:bg-[#141518] border border-stone-200 dark:border-zinc-800 rounded-xl text-xs font-mono text-stone-800 dark:text-zinc-200 whitespace-pre-wrap break-all max-h-48 overflow-y-auto leading-relaxed">
              {parsed.formattedJson ?? parsed.raw}
            </pre>
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Primary Action Footer */}
      <div className="px-4 sm:px-6 py-4 bg-stone-50 dark:bg-[#18191D] border-t border-stone-200 dark:border-zinc-800 flex flex-wrap items-center gap-2.5">
        {parsed.kind === 'url' && parsed.url?.safeHref && (
          <a
            href={parsed.url.safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] sm:min-h-[40px] flex-1 sm:flex-initial justify-center px-4 py-2 bg-[#FDB623] hover:bg-[#F59E0B] text-zinc-950 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Open Link</span>
          </a>
        )}

        {parsed.kind === 'vcard' && parsed.vcard && (
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => {
              const safeName =
                (parsed.vcard!.fullName || 'contact')
                  .toLowerCase()
                  .replace(/[^a-z0-9]+/g, '-')
                  .replace(/^-+|-+$/g, '') || 'contact';
              downloadTextFile(`${safeName}.vcf`, buildVcfDownload(parsed.vcard!, parsed.raw), 'text/vcard');
            }}
            className="min-h-[44px] sm:min-h-[40px] flex-1 sm:flex-initial justify-center px-4 py-2 bg-[#FDB623] hover:bg-[#F59E0B] text-zinc-950 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Download .vcf</span>
          </motion.button>
        )}

        {parsed.kind === 'event' && (
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => downloadTextFile('event.ics', buildIcsDownload(parsed.raw), 'text/calendar')}
            className="min-h-[44px] sm:min-h-[40px] flex-1 sm:flex-initial justify-center px-4 py-2 bg-[#FDB623] hover:bg-[#F59E0B] text-zinc-950 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Download .ics</span>
          </motion.button>
        )}

        {parsed.kind === 'email' && parsed.email?.to && (() => {
          const params = new URLSearchParams();
          if (parsed.email.subject) params.set('subject', parsed.email.subject);
          if (parsed.email.body) params.set('body', parsed.email.body);
          const qs = params.toString().replace(/\+/g, '%20');
          const safeRecipient = parsed.email.to.replace(/[\r\n?#]/g, '');
          return (
            <a
              href={`mailto:${safeRecipient}${qs ? `?${qs}` : ''}`}
              className="min-h-[44px] sm:min-h-[40px] flex-1 sm:flex-initial justify-center px-4 py-2 bg-[#FDB623] hover:bg-[#F59E0B] text-zinc-950 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Mail className="w-4 h-4" />
              <span>Compose Email</span>
            </a>
          );
        })()}

        {parsed.kind === 'phone' && (
          <a
            href={`tel:${parsed.summary.replace(/[^\d+*#() .-]/g, '')}`}
            className="min-h-[44px] sm:min-h-[40px] flex-1 sm:flex-initial justify-center px-4 py-2 bg-[#FDB623] hover:bg-[#F59E0B] text-zinc-950 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Phone className="w-4 h-4" />
            <span>Call Number</span>
          </a>
        )}

        {parsed.kind === 'sms' && parsed.sms && (
          <a
            href={`sms:${parsed.sms.number.replace(/[^\d+*#() .-]/g, '')}${
              parsed.sms.message ? `?body=${encodeURIComponent(parsed.sms.message)}` : ''
            }`}
            className="min-h-[44px] sm:min-h-[40px] flex-1 sm:flex-initial justify-center px-4 py-2 bg-[#FDB623] hover:bg-[#F59E0B] text-zinc-950 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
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
            className="min-h-[44px] sm:min-h-[40px] flex-1 sm:flex-initial justify-center px-4 py-2 bg-[#FDB623] hover:bg-[#F59E0B] text-zinc-950 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <MapPin className="w-4 h-4" />
            <span>View Coordinates</span>
          </a>
        )}

        <motion.button
          whileTap={{ scale: 0.96 }}
          type="button"
          onClick={() => void copyValue('primary', parsed.raw)}
          className="min-h-[44px] sm:min-h-[40px] flex-1 sm:flex-initial justify-center px-4 py-2 bg-white dark:bg-[#272930] hover:bg-stone-100 dark:hover:bg-[#31343D] text-stone-800 dark:text-zinc-100 border border-stone-200 dark:border-zinc-700 text-sm font-medium rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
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
          whileTap={{ scale: 0.96 }}
          type="button"
          onClick={() => onOpenInGenerator(parsed.raw)}
          className="min-h-[44px] sm:min-h-[40px] flex-1 sm:flex-initial justify-center px-4 py-2 bg-white dark:bg-[#272930] hover:bg-stone-100 dark:hover:bg-[#31343D] text-stone-700 dark:text-zinc-200 border border-stone-200 dark:border-zinc-700 text-sm font-medium rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <QrCode className="w-4 h-4 text-amber-600 dark:text-[#FDB623]" />
          <span>Recreate QR</span>
        </motion.button>
      </div>
    </aside>
  );
};
