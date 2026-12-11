export interface QRPoint {
  x: number;
  y: number;
}

export interface QRLocation {
  topLeftCorner: QRPoint;
  topRightCorner: QRPoint;
  bottomRightCorner: QRPoint;
  bottomLeftCorner: QRPoint;
}

export type PayloadKind =
  | 'url'
  | 'wifi'
  | 'vcard'
  | 'email'
  | 'phone'
  | 'sms'
  | 'geo'
  | 'event'
  | 'otp'
  | 'json'
  | 'text';

export type ScanSource = 'camera' | 'image' | 'paste' | 'sample';

export interface WifiPayload {
  ssid: string;
  encryption: 'WPA' | 'WEP' | 'nopass' | string;
  password: string;
  hidden: boolean;
}

export interface VCardPayload {
  fullName: string;
  organization?: string;
  title?: string;
  phone?: string;
  email?: string;
  url?: string;
  address?: string;
  note?: string;
}

export interface EmailPayload {
  to: string;
  subject?: string;
  body?: string;
}

export interface SmsPayload {
  number: string;
  message?: string;
}

export interface GeoPayload {
  latitude: string;
  longitude: string;
  query?: string;
}

export interface EventPayload {
  summary: string;
  start?: string;
  end?: string;
  location?: string;
  description?: string;
}

export interface OtpPayload {
  type: 'totp' | 'hotp';
  label: string;
  issuer?: string;
  account?: string;
  algorithm?: string;
  digits?: string;
  period?: string;
}

export interface UrlPayload {
  href: string;
  safeHref: string | null;
  protocol: string;
  hostname: string;
  pathname: string;
  isHttps: boolean;
  isUnsafeScheme: boolean;
}

export interface ParsedPayload {
  kind: PayloadKind;
  typeLabel: string;
  summary: string;
  raw: string;
  byteLength: number;
  url?: UrlPayload;
  wifi?: WifiPayload;
  vcard?: VCardPayload;
  email?: EmailPayload;
  sms?: SmsPayload;
  geo?: GeoPayload;
  event?: EventPayload;
  otp?: OtpPayload;
  formattedJson?: string;
}

export interface ScanRecord {
  id: string;
  raw: string;
  parsed: ParsedPayload;
  source: ScanSource;
  timestamp: number;
  pinned?: boolean;
}
