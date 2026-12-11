import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Pin,
  QrCode,
  Search,
  Trash2,
} from 'lucide-react';
import { PayloadKind, ScanRecord } from '../types/qr';
import { copyTextToClipboard } from '../utils/clipboard';

interface HistoryViewProps {
  records: ScanRecord[];
  activeRecordId: string | null;
  onSelectRecord: (record: ScanRecord) => void;
  onTogglePin: (id: string) => void;
  onDeleteRecord: (id: string) => void;
  onClearAll: () => void;
  onSwitchToScanner: () => void;
  onCopiedNotice?: (label: string) => void;
}

type FilterCategory = 'all' | 'url' | 'wifi' | 'vcard' | 'other';

function matchesCategory(kind: PayloadKind, filter: FilterCategory): boolean {
  if (filter === 'all') return true;
  if (filter === 'url') return kind === 'url';
  if (filter === 'wifi') return kind === 'wifi';
  if (filter === 'vcard') return kind === 'vcard' || kind === 'email' || kind === 'phone' || kind === 'sms';
  return kind === 'text' || kind === 'json' || kind === 'geo' || kind === 'event' || kind === 'otp';
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  records,
  activeRecordId,
  onSelectRecord,
  onTogglePin,
  onDeleteRecord,
  onClearAll,
  onSwitchToScanner,
  onCopiedNotice,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterCategory>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (records.length === 0) {
      setConfirmClear(false);
    }
  }, [records.length]);

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...records]
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.timestamp - a.timestamp;
      })
      .filter((item) => {
        if (!matchesCategory(item.parsed.kind, filter)) return false;
        if (!q) return true;
        return (
          item.raw.toLowerCase().includes(q) ||
          item.parsed.summary.toLowerCase().includes(q) ||
          item.parsed.typeLabel.toLowerCase().includes(q)
        );
      });
  }, [records, filter, query]);

  const handleCopy = async (id: string, raw: string) => {
    const ok = await copyTextToClipboard(raw);
    if (ok) {
      setCopiedId(id);
      onCopiedNotice?.('Copied payload to clipboard');
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } else {
      onCopiedNotice?.('Clipboard access blocked by browser');
    }
  };

  const handleExportCsv = () => {
    const header = ['Timestamp', 'Type', 'Source', 'Summary', 'Raw Payload'];
    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const rows = filteredRecords.map((r) => [
      new Date(r.timestamp).toISOString(),
      r.parsed.typeLabel,
      r.source,
      r.parsed.summary,
      r.raw,
    ]);
    const csv = [header, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
    downloadFile('aperture-qr-history.csv', csv, 'text/csv;charset=utf-8;');
  };

  return (
    <section className="bg-white dark:bg-[#1E1F24] border border-stone-200 dark:border-zinc-800 rounded-2xl overflow-hidden transition-colors shadow-xs">
      <div className="px-4 sm:px-5 py-4 border-b border-stone-200 dark:border-zinc-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-stone-900 dark:text-white">Scan History</h1>
          <p className="text-sm text-stone-500 dark:text-zinc-400">
            Stored locally in your browser ·{' '}
            <span className="font-mono tabular-nums">{records.length}</span> saved{' '}
            {records.length === 1 ? 'entry' : 'entries'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            disabled={filteredRecords.length === 0}
            onClick={handleExportCsv}
            className="min-h-[40px] px-3.5 py-1.5 bg-white dark:bg-[#272930] hover:bg-stone-50 dark:hover:bg-[#31343D] disabled:opacity-40 text-stone-700 dark:text-zinc-200 border border-stone-200 dark:border-zinc-700 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </motion.button>

          {records.length > 0 && (
            confirmClear ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="min-h-[40px] px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-medium whitespace-nowrap shrink-0"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[40px] px-3 py-1.5 bg-stone-100 dark:bg-[#272930] hover:bg-stone-200 dark:hover:bg-[#31343D] text-stone-700 dark:text-zinc-200 rounded-xl text-xs font-medium whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="min-h-[40px] px-3.5 py-1.5 bg-white dark:bg-[#272930] hover:bg-red-50 dark:hover:bg-red-950/40 text-red-700 dark:text-red-400 border border-stone-200 dark:border-zinc-700 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear History</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="px-4 sm:px-5 py-3 bg-stone-50/70 dark:bg-[#18191D] border-b border-stone-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-stone-200/70 dark:bg-[#141518] rounded-xl overflow-x-auto max-w-full">
          {(
            [
              ['all', 'All'],
              ['url', 'Links'],
              ['wifi', 'Wi-Fi'],
              ['vcard', 'Contacts'],
              ['other', 'Text & Data'],
            ] as Array<[FilterCategory, string]>
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`relative min-h-[40px] sm:min-h-[34px] px-3.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                filter === value
                  ? 'text-zinc-950 font-semibold'
                  : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200'
              }`}
            >
              {filter === value && (
                <motion.span
                  layoutId="history-filter-pill"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  className="absolute inset-0 bg-[#FDB623] rounded-lg shadow-xs"
                />
              )}
              <span className="relative z-10">{label}</span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-stone-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search scans or payloads…"
            aria-label="Search scan history"
            className="w-full min-h-[44px] sm:min-h-[38px] pl-9 pr-3 py-1.5 bg-white dark:bg-[#272930] border border-stone-200 dark:border-zinc-700 rounded-xl text-base sm:text-sm text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDB623]"
          />
        </div>
      </div>

      {/* List / Empty State */}
      {filteredRecords.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <p className="text-sm font-medium text-stone-900 dark:text-white mb-1">
            {records.length === 0 ? 'No scans recorded yet' : 'No matching scans'}
          </p>
          <p className="text-sm text-stone-500 dark:text-zinc-400 mb-5">
            {records.length === 0
              ? 'Decoded QR codes from your camera, image uploads, or clipboard will be logged here.'
              : 'Try clearing your search query or switching the category filter.'}
          </p>
          {records.length === 0 && (
            <motion.button
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={onSwitchToScanner}
              className="min-h-[44px] px-5 py-2 bg-[#FDB623] hover:bg-[#F59E0B] text-zinc-950 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              Go to Scanner
            </motion.button>
          )}
        </div>
      ) : (
        <>
          {/* Mobile Animated Card Rows (Inspired by Screen 3) */}
          <div className="md:hidden p-3 space-y-2.5">
            <AnimatePresence initial={false}>
              {filteredRecords.map((item) => {
                const isSelected = item.id === activeRecordId;
                return (
                  <motion.div
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: -24 }}
                    transition={{ duration: 0.18 }}
                    className={`rounded-xl border px-3.5 py-3 transition-colors ${
                      isSelected
                        ? 'bg-amber-50/70 dark:bg-[#2A2C34] border-amber-300 dark:border-[#FDB623]/50'
                        : 'bg-stone-50 dark:bg-[#25272D] border-stone-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectRecord(item);
                          onSwitchToScanner();
                        }}
                        className="min-w-0 flex-1 flex items-center gap-3 text-left"
                      >
                        <div className="w-10 h-10 rounded-lg bg-white dark:bg-[#1E1F24] border border-stone-200 dark:border-zinc-700 flex items-center justify-center shrink-0">
                          <QrCode className="w-5 h-5 text-amber-600 dark:text-[#FDB623]" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-stone-900 dark:text-zinc-100 truncate">
                            {item.parsed.summary}
                          </p>
                          <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-zinc-400 mt-0.5">
                            <span>{item.parsed.typeLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {new Date(item.timestamp).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onTogglePin(item.id)}
                          aria-label={item.pinned ? 'Unpin scan' : 'Pin scan'}
                          className={`min-h-[44px] min-w-[44px] rounded-lg inline-flex items-center justify-center transition-colors ${
                            item.pinned
                              ? 'text-amber-600 dark:text-[#FDB623] bg-amber-100/70 dark:bg-[#FDB623]/15'
                              : 'text-stone-400 dark:text-zinc-500 hover:bg-stone-200/60 dark:hover:bg-zinc-800'
                          }`}
                        >
                          <Pin className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(item.id, item.raw)}
                          aria-label="Copy payload"
                          className="min-h-[44px] min-w-[44px] rounded-lg text-stone-500 dark:text-zinc-400 hover:bg-stone-200/60 dark:hover:bg-zinc-800 inline-flex items-center justify-center transition-colors"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRecord(item.id)}
                          aria-label="Delete scan"
                          className="min-h-[44px] min-w-[44px] rounded-lg text-amber-600 dark:text-[#FDB623] hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center justify-center transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          {/* Desktop High-Density Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-200 dark:border-zinc-800 text-xs font-medium text-stone-500 dark:text-zinc-400">
                  <th className="py-2.5 pl-5 pr-3">Type</th>
                  <th className="py-2.5 px-3">Decoded Summary</th>
                  <th className="py-2.5 px-3">Source</th>
                  <th className="py-2.5 px-3 text-right">Time</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-zinc-800/80 text-sm">
                {filteredRecords.map((item) => {
                  const isSelected = item.id === activeRecordId;
                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-amber-50/70 dark:bg-[#FDB623]/10'
                          : 'hover:bg-stone-50/80 dark:hover:bg-[#25272D]'
                      }`}
                    >
                      <td className="py-2.5 pl-5 pr-3 whitespace-nowrap font-medium text-stone-800 dark:text-zinc-200">
                        <span className="inline-flex items-center gap-2">
                          <QrCode className="w-4 h-4 text-amber-600 dark:text-[#FDB623] shrink-0" />
                          <span>{item.parsed.typeLabel}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3 max-w-[360px]">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectRecord(item);
                            onSwitchToScanner();
                          }}
                          className="text-left w-full group"
                        >
                          <div className="font-medium text-stone-900 dark:text-zinc-100 group-hover:text-amber-700 dark:group-hover:text-[#FDB623] truncate">
                            {item.parsed.summary}
                          </div>
                          <div className="text-xs font-mono text-stone-500 dark:text-zinc-400 truncate">
                            {item.raw}
                          </div>
                        </button>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-stone-600 dark:text-zinc-400 capitalize">
                        {item.source}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono text-xs text-stone-500 dark:text-zinc-400 tabular-nums">
                        {new Date(item.timestamp).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onTogglePin(item.id)}
                            aria-label={item.pinned ? 'Unpin scan' : 'Pin scan'}
                            title={item.pinned ? 'Pinned' : 'Pin'}
                            className={`min-h-[34px] min-w-[34px] rounded-lg inline-flex items-center justify-center transition-colors ${
                              item.pinned
                                ? 'text-amber-700 dark:text-[#FDB623] bg-amber-100/70 dark:bg-[#FDB623]/15'
                                : 'text-stone-400 dark:text-zinc-500 hover:text-stone-700 dark:hover:text-zinc-200 hover:bg-stone-100 dark:hover:bg-zinc-800'
                            }`}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopy(item.id, item.raw)}
                            aria-label="Copy payload"
                            title="Copy payload"
                            className="min-h-[34px] min-w-[34px] rounded-lg text-stone-500 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center transition-colors"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectRecord(item);
                              onSwitchToScanner();
                            }}
                            aria-label="Inspect scan"
                            title="Inspect"
                            className="min-h-[34px] min-w-[34px] rounded-lg text-stone-500 dark:text-zinc-400 hover:text-amber-700 dark:hover:text-[#FDB623] hover:bg-stone-100 dark:hover:bg-zinc-800 inline-flex items-center justify-center transition-colors"
                          >
                            <ArrowUpRight className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteRecord(item.id)}
                            aria-label="Delete scan"
                            title="Delete"
                            className="min-h-[34px] min-w-[34px] rounded-lg text-stone-400 dark:text-zinc-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center justify-center transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
};
