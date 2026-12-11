# Aperture QR — Optical QR Code Scanner, Payload Inspector & Studio

> Fast, private, on-device QR code scanner and generator built with **React 19**, **TypeScript**, **Tailwind CSS v4**, **Motion**, and **jsQR**.

<p align="center">
  <img src="./docs/aperture-qr-animated.svg" alt="Aperture QR Animated Optical Scanner Demo" width="100%" />
</p>

## Preview Gallery

| Light Mode Studio | Dark Mode Instrument UI |
| :---: | :---: |
| ![Aperture QR Light Mode Preview](./src/assets/images/readme_hero_banner_1796962956509.jpg) | ![Aperture QR Dark Mode Preview](./src/assets/images/readme_dark_preview_1796962959402.jpg) |
| [View Light Mode Asset](./src/assets/images/readme_hero_banner_1796962956509.jpg) | [View Dark Mode Asset](./src/assets/images/readme_dark_preview_1796962959402.jpg) |

- **Animated Live Preview SVG:** [`docs/aperture-qr-animated.svg`](./docs/aperture-qr-animated.svg)
- **Hero Light Preview Image:** [`src/assets/images/readme_hero_banner_1796962956509.jpg`](./src/assets/images/readme_hero_banner_1796962956509.jpg)
- **Dark Mode UI Preview Image:** [`src/assets/images/readme_dark_preview_1796962959402.jpg`](./src/assets/images/readme_dark_preview_1796962959402.jpg)

---

## Features

### Optical Scanning & Capture
- **Live Camera Viewfinder**: Real-time WebRTC (`getUserMedia`) QR decoding with corner reticle tracking, animated laser sweep, and duplicate-frame throttling.
- **Extra Camera Controls**: Multi-camera selector, **Mirror / Flip** horizontal toggle for laptop webcams, **Hardware Zoom** slider (when supported by device), **Flashlight / Torch** toggle, and **Pause / Resume** frame lock.
- **Drag-and-Drop & File Upload**: Decode PNG, JPG, WebP, or SVG captures with multi-pass resolution scaling and an exact SVG polygon overlay highlighting the localized QR corners.
- **Global Clipboard Paste (`Ctrl+V` / `Cmd+V`)**: Paste any screenshot anywhere in the app to decode it immediately.
- **Instant Sample Verification**: One-click generated test QR samples (URL, Wi-Fi, vCard) for testing without a physical QR code or webcam.

### Smart Payload Inspector & Actions
- **Website URLs**: Host & HTTPS transport inspection, unsafe scheme protection (`javascript:` / `data:` blocked), and one-click external launch.
- **Wi-Fi Credentials (`WIFI:`)**: Extracts SSID, encryption protocol (`WPA`/`WEP`/`Open`), hidden flag, masked password reveal toggle, and 1-click copy.
- **Contacts (`vCard`) & Calendar (`VEVENT`)**: Structured contact and event breakdown with `.vcf` and `.ics` file downloads.
- **2FA / OTP (`otpauth://`), Email, SMS, Geo & JSON**: Pretty-prints JSON payloads and extracts TOTP/HOTP parameters, coordinates, and mail/SMS fields.

### Design, Dark Mode & Animation
- **Dual-Theme Light & Dark Mode**: Persistent Light/Dark theme switch (`localStorage` + `prefers-color-scheme` auto-detection) with Tailwind v4 `@custom-variant dark` and zero-flash pre-hydration syncing.
- **Fluid Motion Animations**: Powered by `motion/react` (`MotionConfig reducedMotion="user"`) with animated laser sweep, smooth tab/filter sliding indicators, payload reveal transitions, and live toast notifications.
- **Local Scan History & CSV Export**: Searchable, filterable, pinnable scan log stored locally in `localStorage` with CSV export.
- **Built-in QR Studio**: Compose URL/Text, Wi-Fi, or vCard QR codes with configurable error correction (`L/M/Q/H`), color presets, PNG/SVG download, clipboard image copy, and round-trip `"Test in Scanner"` verification.

---

## Website Setup Guide

### 1. Prerequisites
- **Node.js** `v18+` (recommended `v20+` or `v22+`)
- **npm** (or `bun` / `pnpm`)
- A modern browser (Chrome, Edge, Safari, or Firefox) with camera access over `localhost` or `HTTPS`

### 2. Installation & Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start the development server on port 3000
npm run dev
```

Open **`http://localhost:3000`** in your browser.

### 3. Build & Verify for Production

```bash
# Type-check with TypeScript
npm run lint

# Build optimized production bundle into dist/
npm run build

# Preview the production build locally
npm run preview
```

### 4. Camera Permissions & HTTPS Notes
- Browsers allow `navigator.mediaDevices.getUserMedia()` on `http://localhost` and any `https://` origin.
- If camera access is denied or unavailable (for example in a headless environment or desktop without a webcam), **Aperture QR** gracefully switches focus to **Image Upload**, **Drag & Drop**, **Clipboard Paste (`Ctrl+V`)**, and **Sample QR Verification**.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + V` / `Cmd + V` | Paste an image or screenshot from clipboard and decode immediately |
| `Alt + 1` | Switch to **Scanner** view |
| `Alt + 2` | Switch to **History** view |
| `Alt + 3` | Switch to **Create QR** studio |
| `Alt + D` | Toggle **Dark Mode** / **Light Mode** |
| `Alt + U` | Open **Upload Image** file picker |

---

## Project Structure

```text
├── docs/
│   └── aperture-qr-animated.svg       # Animated SVG workflow preview for README
├── src/
│   ├── assets/images/                 # Generated preview screenshots
│   ├── components/
│   │   ├── ViewfinderDeck.tsx         # Live camera, zoom, mirror, torch & image dropzone
│   │   ├── PayloadInspector.tsx       # Structured parser output & safe actions
│   │   ├── HistoryView.tsx            # Searchable scan log, pin & CSV export
│   │   └── GeneratorView.tsx          # QR Studio with PNG/SVG export & round-trip test
│   ├── types/
│   │   └── qr.ts                      # TypeScript types for decoded QR payloads & records
│   ├── utils/
│   │   ├── qrDecoder.ts               # Multi-pass jsQR image/canvas decoder & chime
│   │   └── qrParser.ts                # URL, Wi-Fi, vCard, OTP, Event, Geo & JSON parser
│   ├── App.tsx                        # App shell, Dark Mode, MotionConfig & shortcuts
│   └── index.css                      # Tailwind v4 setup & @custom-variant dark
├── index.html                         # Fonts, metadata & pre-hydration theme sync
└── package.json
```

---

## Privacy

All camera frames, uploaded images, clipboard screenshots, and generated QR codes are processed **100% locally in your browser**. Nothing is uploaded to external servers.
