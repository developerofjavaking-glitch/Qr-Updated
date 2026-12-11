import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Pin,
  Search,
  Trash2,
} from 'lucide-react';
import { PayloadKind, ScanRecord } from '../types/qr';

interface HistoryViewProps {
  records: ScanRecord[];
  activeRecordId: string | null;
  onSelectRecord: (record: ScanRecord) => void;
  onTogglePin: (id: string) => void;
  onDeleteRecord: (id: string) => void;
  onClearAll: () => void;
  onSwitchToScanner: () => void;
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
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterCategory>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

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
    try {
      await navigator.clipboard.writeText(raw);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // Ignore clipboard error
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
    <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden transition-colors">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 dark:text-white">Scan History</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Stored locally in your browser ·{' '}
            <span className="font-mono tabular-nums">{records.length}</span> saved{' '}
            {records.length === 1 ? 'entry' : 'entries'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={filteredRecords.length === 0}
            onClick={handleExportCsv}
            className="min-h-[38px] px-3.5 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          {records.length > 0 && (
            confirmClear ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-medium whitespace-nowrap shrink-0"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[38px] px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="min-h-[38px] px-3.5 py-1.5 bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/40 text-red-700 dark:text-red-400 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear History</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg overflow-x-auto max-w-full">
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
              className={`relative min-h-[32px] px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === value
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {filter === value && (
                <motion.span
                  layoutId="history-filter-pill"
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute inset-0 bg-white dark:bg-slate-700 rounded-md shadow-xs"
                />
              )}
              <span className="relative z-10">{label}</span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search scans or payloads…"
            aria-label="Search scan history"
            className="w-full min-h-[38px] pl-9 pr-3 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          />
        </div>
      </div>

      {/* Table / Empty State */}
      {filteredRecords.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <p className="text-sm font-medium text-slate-900 dark:text-white mb-1">
            {records.length === 0 ? 'No scans recorded yet' : 'No matching scans'}
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
            {records.length === 0
              ? 'Decoded QR codes from your camera, image uploads, or clipboard will be logged here.'
              : 'Try clearing your search query or switching the category filter.'}
          </p>
          {records.length === 0 && (
            <button
              type="button"
              onClick={onSwitchToScanner}
              className="min-h-[40px] px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Go to Scanner
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pl-5 pr-3">Type</th>
                <th className="py-2.5 px-3">Decoded Summary</th>
                <th className="py-2.5 px-3 hidden md:table-cell">Source</th>
                <th className="py-2.5 px-3 text-right">Time</th>
                <th className="py-2.5 pl-3 pr-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
              {filteredRecords.map((item) => {
                const isSelected = item.id === activeRecordId;
                return (
                  <tr
                    key={item.id}
                    className={`transition-colors ${
                      isSelected
                        ? 'bg-blue-50/50 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <td className="py-2.5 pl-5 pr-3 whitespace-nowrap font-medium text-slate-800 dark:text-slate-200">
                      {item.parsed.typeLabel}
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
                        <div className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-blue-400 truncate">
                          {item.parsed.summary}
                        </div>
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                          {item.raw}
                        </div>
                      </button>
                    </td>
                    <td className="py-2.5 px-3 hidden md:table-cell whitespace-nowrap text-slate-600 dark:text-slate-400 capitalize">
                      {item.source}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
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
                          className={`min-h-[34px] min-w-[34px] rounded-md inline-flex items-center justify-center transition-colors ${
                            item.pinned
                              ? 'text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60'
                              : 'text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopy(item.id, item.raw)}
                          aria-label="Copy payload"
                          title="Copy payload"
                          className="min-h-[34px] min-w-[34px] rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors"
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
                          className="min-h-[34px] min-w-[34px] rounded-md text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors"
                        >
                          <ArrowUpRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRecord(item.id)}
                          aria-label="Delete scan"
                          title="Delete"
                          className="min-h-[34px] min-w-[34px] rounded-md text-slate-400 dark:text-slate-500 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center justify-center transition-colors"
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
      )}
    </section>
  );
};
