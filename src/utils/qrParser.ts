import {
  EmailPayload,
  EventPayload,
  GeoPayload,
  OtpPayload,
  ParsedPayload,
  SmsPayload,
  UrlPayload,
  VCardPayload,
  WifiPayload,
} from '../types/qr';

const SAFE_URL_PROTOCOLS = new Set(['http:', 'https:']);

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function unescapeWifiValue(value: string): string {
  return value.replace(/\\([\\;,":])/g, '$1');
}

function parseWifi(raw: string): WifiPayload | null {
  if (!/^WIFI:/i.test(raw)) return null;
  const body = raw.slice(5);
  const fields: Record<string, string> = {};
  let currentKey = '';
  let currentVal = '';
  let readingKey = true;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (readingKey) {
      if (ch === ':') {
        readingKey = false;
      } else if (ch !== ';') {
        currentKey += ch;
      }
    } else {
      if (ch === '\\' && i + 1 < body.length) {
        currentVal += ch + body[i + 1];
        i++;
      } else if (ch === ';') {
        if (currentKey) {
          fields[currentKey.toUpperCase()] = unescapeWifiValue(currentVal);
        }
        currentKey = '';
        currentVal = '';
        readingKey = true;
      } else {
        currentVal += ch;
      }
    }
  }
  if (currentKey) {
    fields[currentKey.toUpperCase()] = unescapeWifiValue(currentVal);
  }

  return {
    ssid: fields['S'] || 'Unnamed Network',
    encryption: fields['T'] || 'nopass',
    password: fields['P'] || '',
    hidden: fields['H']?.toLowerCase() === 'true',
  };
}

function unfoldLines(raw: string): string[] {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
}

function unescapeVCardValue(value: string): string {
  return value
    .replace(/\\n/gi, ', ')
    .replace(/\\([,;:\\])/g, '$1')
    .trim();
}

function parseVCard(raw: string): VCardPayload | null {
  if (!/BEGIN:VCARD/i.test(raw)) return null;
  const lines = unfoldLines(raw);
  const vcard: VCardPayload = {
    fullName: '',
  };

  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const keyPart = line.slice(0, colonIdx).toUpperCase();
    const rawVal = line.slice(colonIdx + 1).trim();
    if (!rawVal) continue;
    const baseKey = keyPart.split(';')[0].replace(/^ITEM\d+\./, '');

    switch (baseKey) {
      case 'FN':
        vcard.fullName = unescapeVCardValue(rawVal);
        break;
      case 'N':
        if (!vcard.fullName) {
          const parts = rawVal
            .split(';')
            .slice(0, 2)
            .map((p) => unescapeVCardValue(p))
            .filter(Boolean);
          vcard.fullName = parts.reverse().join(' ').trim();
        }
        break;
      case 'ORG':
        vcard.organization = rawVal
          .split(';')
          .map((p) => unescapeVCardValue(p))
          .filter(Boolean)
          .join(' · ');
        break;
      case 'TITLE':
        vcard.title = unescapeVCardValue(rawVal);
        break;
      case 'TEL':
        if (!vcard.phone) vcard.phone = unescapeVCardValue(rawVal);
        break;
      case 'EMAIL':
        if (!vcard.email) vcard.email = unescapeVCardValue(rawVal);
        break;
      case 'URL':
        if (!vcard.url) vcard.url = rawVal;
        break;
      case 'ADR':
        if (!vcard.address) {
          vcard.address = rawVal
            .split(';')
            .map((s) => unescapeVCardValue(s))
            .filter(Boolean)
            .join(', ');
        }
        break;
      case 'NOTE':
        vcard.note = unescapeVCardValue(rawVal);
        break;
    }
  }

  if (!vcard.fullName) {
    vcard.fullName = vcard.organization || vcard.email || vcard.phone || 'Contact Card';
  }

  return vcard;
}

function parseEvent(raw: string): EventPayload | null {
  if (!/BEGIN:VEVENT/i.test(raw)) return null;
  const lines = unfoldLines(raw);
  const event: EventPayload = { summary: 'Calendar Event' };

  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const baseKey = line.slice(0, colonIdx).split(';')[0].toUpperCase();
    const val = line.slice(colonIdx + 1).trim();
    if (!val) continue;

    if (baseKey === 'SUMMARY') event.summary = val;
    if (baseKey === 'DTSTART') event.start = formatIcsDate(val);
    if (baseKey === 'DTEND') event.end = formatIcsDate(val);
    if (baseKey === 'LOCATION') event.location = val;
    if (baseKey === 'DESCRIPTION') event.description = val;
  }

  return event;
}

function formatIcsDate(val: string): string {
  const match = val.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
  if (!match) return val;
  const [, y, m, d, hh, mm, ss, z] = match;
  if (!hh) return `${y}-${m}-${d}`;
  return `${y}-${m}-${d} ${hh}:${mm}${ss ? `:${ss}` : ''}${z ? ' UTC' : ''}`;
}

function parseEmail(raw: string): EmailPayload | null {
  if (/^mailto:/i.test(raw)) {
    const withoutScheme = raw.slice(7);
    const qIdx = withoutScheme.indexOf('?');
    const toPart = qIdx === -1 ? withoutScheme : withoutScheme.slice(0, qIdx);
    const queryPart = qIdx === -1 ? '' : withoutScheme.slice(qIdx + 1);
    const params = new URLSearchParams(queryPart);
    const to = safeDecodeURIComponent(toPart || '') || params.get('to') || '';
    return {
      to: to.trim(),
      subject: params.get('subject') || undefined,
      body: params.get('body') || undefined,
    };
  }

  if (/^MATMSG:/i.test(raw)) {
    const toMatch = raw.match(/TO:([^;]*)/i);
    const subMatch = raw.match(/SUB:([^;]*)/i);
    const bodyMatch = raw.match(/BODY:([^;]*)/i);
    return {
      to: toMatch?.[1]?.trim() || '',
      subject: subMatch?.[1]?.trim() || undefined,
      body: bodyMatch?.[1]?.trim() || undefined,
    };
  }

  return null;
}

function parseSms(raw: string): SmsPayload | null {
  const match = raw.match(/^(?:SMSTO|sms):([^?:]+)(?:([:?])(.*))?$/i);
  if (!match) return null;
  const number = safeDecodeURIComponent(match[1].trim());
  const sep = match[2];
  const rest = match[3] || '';
  let message: string | undefined;

  if (rest) {
    if (sep === '?' || /^body=/i.test(rest)) {
      const params = new URLSearchParams(rest);
      const bodyParam = params.get('body') ?? params.get('BODY');
      message = bodyParam !== null ? bodyParam : safeDecodeURIComponent(rest);
    } else {
      message = safeDecodeURIComponent(rest);
    }
  }

  return { number, message: message || undefined };
}

function parseGeo(raw: string): GeoPayload | null {
  const match = raw.match(/^geo:([+-]?\d+(?:\.\d+)?),([+-]?\d+(?:\.\d+)?)(?:,[+-]?\d+(?:\.\d+)?)?(?:\?(.*))?$/i);
  if (!match) return null;
  const params = new URLSearchParams(match[3] || '');
  return {
    latitude: match[1],
    longitude: match[2],
    query: params.get('q') || undefined,
  };
}

function parseOtp(raw: string): OtpPayload | null {
  if (!/^otpauth:\/\//i.test(raw)) return null;
  try {
    const url = new URL(raw);
    const type = url.hostname.toLowerCase() === 'hotp' ? 'hotp' : 'totp';
    const rawLabel = safeDecodeURIComponent(url.pathname.replace(/^\//, ''));
    const [issuerFromLabel, accountFromLabel] = rawLabel.includes(':')
      ? rawLabel.split(':', 2)
      : [undefined, rawLabel];
    const issuer = url.searchParams.get('issuer') || issuerFromLabel;
    return {
      type,
      label: rawLabel || 'Authenticator Key',
      issuer: issuer?.trim(),
      account: accountFromLabel?.trim(),
      algorithm: url.searchParams.get('algorithm') || 'SHA1',
      digits: url.searchParams.get('digits') || '6',
      period: url.searchParams.get('period') || '30',
    };
  } catch {
    return null;
  }
}

function parseUrl(raw: string): UrlPayload | null {
  const trimmed = raw.trim();
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    const scheme = trimmed.split(':')[0].toLowerCase() + ':';
    return {
      href: trimmed,
      safeHref: null,
      protocol: scheme,
      hostname: 'Blocked Scheme',
      pathname: '',
      isHttps: false,
      isUnsafeScheme: true,
    };
  }

  let candidate = trimmed;
  if (/^www\./i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  if (!/^https?:\/\//i.test(candidate)) {
    return null;
  }

  try {
    const url = new URL(candidate);
    const isSafe = SAFE_URL_PROTOCOLS.has(url.protocol);
    return {
      href: trimmed,
      safeHref: isSafe ? url.toString() : null,
      protocol: url.protocol,
      hostname: url.hostname,
      pathname: url.pathname + url.search + url.hash,
      isHttps: url.protocol === 'https:',
      isUnsafeScheme: !isSafe,
    };
  } catch {
    return null;
  }
}

export function sanitizeExternalUrl(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed) && !/^https?:/i.test(trimmed)) {
    return null;
  }
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    return SAFE_URL_PROTOCOLS.has(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

export function parseQrPayload(raw: string): ParsedPayload {
  const byteLength = new TextEncoder().encode(raw).length;
  const trimmed = raw.trim();

  const wifi = parseWifi(trimmed);
  if (wifi) {
    return {
      kind: 'wifi',
      typeLabel: 'Wi-Fi Network',
      summary: `${wifi.ssid} (${wifi.encryption === 'nopass' ? 'Open' : wifi.encryption})`,
      raw,
      byteLength,
      wifi,
    };
  }

  const vcard = parseVCard(trimmed);
  if (vcard) {
    return {
      kind: 'vcard',
      typeLabel: 'Contact Card',
      summary: vcard.fullName + (vcard.organization ? ` · ${vcard.organization}` : ''),
      raw,
      byteLength,
      vcard,
    };
  }

  const event = parseEvent(trimmed);
  if (event) {
    return {
      kind: 'event',
      typeLabel: 'Calendar Event',
      summary: event.summary + (event.start ? ` · ${event.start}` : ''),
      raw,
      byteLength,
      event,
    };
  }

  const otp = parseOtp(trimmed);
  if (otp) {
    return {
      kind: 'otp',
      typeLabel: 'Authenticator Key',
      summary: otp.issuer ? `${otp.issuer}${otp.account ? ` (${otp.account})` : ''}` : otp.label,
      raw,
      byteLength,
      otp,
    };
  }

  const email = parseEmail(trimmed);
  if (email) {
    return {
      kind: 'email',
      typeLabel: 'Email Address',
      summary: email.to + (email.subject ? ` · ${email.subject}` : ''),
      raw,
      byteLength,
      email,
    };
  }

  const sms = parseSms(trimmed);
  if (sms) {
    return {
      kind: 'sms',
      typeLabel: 'SMS Message',
      summary: sms.number + (sms.message ? ` · ${sms.message}` : ''),
      raw,
      byteLength,
      sms,
    };
  }

  if (/^tel:/i.test(trimmed)) {
    const number = safeDecodeURIComponent(trimmed.slice(4).trim());
    if (number) {
      return {
        kind: 'phone',
        typeLabel: 'Phone Number',
        summary: number,
        raw,
        byteLength,
      };
    }
  }

  const geo = parseGeo(trimmed);
  if (geo) {
    return {
      kind: 'geo',
      typeLabel: 'Coordinates',
      summary: `${geo.latitude}, ${geo.longitude}`,
      raw,
      byteLength,
      geo,
    };
  }

  const url = parseUrl(trimmed);
  if (url) {
    return {
      kind: 'url',
      typeLabel: url.isUnsafeScheme ? 'Blocked Link' : 'Website URL',
      summary: url.isUnsafeScheme ? `${url.protocol} script payload` : url.hostname + (url.pathname !== '/' ? url.pathname : ''),
      raw,
      byteLength,
      url,
    };
  }

  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      const parsedJson = JSON.parse(trimmed);
      const formattedJson = JSON.stringify(parsedJson, null, 2);
      return {
        kind: 'json',
        typeLabel: 'JSON Data',
        summary: Array.isArray(parsedJson) ? `Array (${parsedJson.length} items)` : `Object (${Object.keys(parsedJson).length} keys)`,
        raw,
        byteLength,
        formattedJson,
      };
    } catch {
      // Not valid JSON, fall through to plain text
    }
  }

  const singleLine = trimmed.replace(/\s+/g, ' ');
  return {
    kind: 'text',
    typeLabel: 'Plain Text',
    summary: singleLine.length > 80 ? `${singleLine.slice(0, 80)}…` : singleLine || 'Empty payload',
    raw,
    byteLength,
  };
}

export function buildVcfDownload(vcard: VCardPayload, raw: string): string {
  if (/BEGIN:VCARD/i.test(raw)) return raw.replace(/\r?\n/g, '\r\n');
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${vcard.fullName}`,
    vcard.organization ? `ORG:${vcard.organization}` : '',
    vcard.title ? `TITLE:${vcard.title}` : '',
    vcard.phone ? `TEL:${vcard.phone}` : '',
    vcard.email ? `EMAIL:${vcard.email}` : '',
    vcard.url ? `URL:${vcard.url}` : '',
    vcard.address ? `ADR:;;${vcard.address};;;;` : '',
    'END:VCARD',
  ].filter(Boolean);
  return lines.join('\r\n');
}

export function buildIcsDownload(raw: string): string {
  if (/BEGIN:VCALENDAR/i.test(raw)) return raw.replace(/\r?\n/g, '\r\n');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Aperture QR//EN',
    raw.trim().replace(/\r?\n/g, '\r\n'),
    'END:VCALENDAR',
  ].join('\r\n');
}
