# Aperture QR — Optical QR Code Scanner, Payload Inspector & Studio

> Fast, private, on-device QR code scanner, structured payload inspector, and QR generator studio built with **React 19**, **TypeScript**, **Tailwind CSS v4**, **Motion**, **qrcode**, and **jsQR**.

<p align="center">
  <img src="./docs/aperture-qr-animated.svg" alt="Aperture QR Matte Charcoal & Amber Animated Optical Scanner Demo" width="100%" />
</p>

---

## Animated Setup & Mobile Workflow Preview

<p align="center">
  <img src="./docs/aperture-qr-workflow-animated.svg" alt="Aperture QR Animated Setup Guide and Mobile Viewfinder Dock Preview" width="100%" />
</p>

## Preview Gallery & Visual Assets

| Light Mode Studio | Dark Mode Instrument UI |
| :---: | :---: |
| ![Aperture QR Light Mode Preview](./src/assets/images/readme_hero_banner_1796962956509.jpg) | ![Aperture QR Dark Mode Preview](./src/assets/images/readme_dark_preview_1796962959402.jpg) |
| [View Light Mode Asset](./src/assets/images/readme_hero_banner_1796962956509.jpg) | [View Dark Mode Asset](./src/assets/images/readme_dark_preview_1796962959402.jpg) |

- **Animated Optical Scanner SVG:** [`docs/aperture-qr-animated.svg`](./docs/aperture-qr-animated.svg)
- **Animated Setup & Mobile Workflow SVG:** [`docs/aperture-qr-workflow-animated.svg`](./docs/aperture-qr-workflow-animated.svg)
- **Hero Light Preview Image:** [`src/assets/images/readme_hero_banner_1796962956509.jpg`](./src/assets/images/readme_hero_banner_1796962956509.jpg)
- **Dark Mode UI Preview Image:** [`src/assets/images/readme_dark_preview_1796962959402.jpg`](./src/assets/images/readme_dark_preview_1796962959402.jpg)

---

## Key Features

### 1. Optical Scanning & Capture
- **Live Camera Viewfinder**: Real-time WebRTC (`getUserMedia`) QR decoding with animated warm-amber (`#FDB623`) corner brackets, optical laser sweep, emerald lock-on ring, and duplicate-frame throttling.
- **Floating Camera Instrument Bar & Zoom Dock**: Multi-camera selector (with automatic fallback if an unplugged camera fails constraints), **Mirror / Flip** toggle, **Hardware or Digital Zoom** slider (`1.0×`–`2.5×`), **Flashlight / Torch** toggle, and **Pause / Resume** frame lock.
- **Drag-and-Drop & Multi-Pass Image Decoder**: Decode PNG, JPG, WebP, or SVG files with multi-pass resolution scaling (downscale, native, and crisp 2× pixel upscale for small codes) plus an aligned SVG polygon overlay highlighting localized QR corners.
- **Global Clipboard Paste (`Ctrl+V` / `Cmd+V`)**: Paste any screenshot anywhere in the app to switch to the scanner and decode immediately.
- **Instant Sample Verification**: One-click generated test QR samples (**Sample URL**, **Sample Wi-Fi**, **Sample Contact**) to test decoding without a webcam or external phone.

### 2. Smart Payload Inspector & Safe Actions
- **Website URLs**: Host & HTTPS transport inspection, automatic blocking of unsafe schemes (`javascript:`, `data:`, `vbscript:`, `file:`), and safe external launch.
- **Wi-Fi Credentials (`WIFI:`)**: Parses SSID, security protocol (`WPA`/`WEP`/`Open`), and hidden network flag with masked password toggle (auto-masked again when switching scans) and one-click copy.
- **Contacts (`vCard` / Apple `ITEMn.`) & Calendar (`VEVENT`)**: Unescapes structured fields and exports standards-compliant CRLF `.vcf` and `.ics` downloads.
- **2FA / OTP (`otpauth://`), Email (`mailto:` / `MATMSG:`), SMS (`SMSTO:` / `sms:`), Geo & JSON**: Extracts TOTP/HOTP parameters, coordinates with optional map labels, pre-populated email subject/body & SMS body links, and pretty-printed JSON payloads.
- **Resilient Clipboard Copy**: Uses the async Clipboard API with a hidden-textarea fallback for restricted iframe or non-HTTPS environments.

### 3. Mobile-First Ergonomics, Dark Mode & Animation
- **Matte Charcoal & Warm Amber Design**: Dark mode default (`#141518` / `#1E1F24` / `#FDB623`) with persistent Light/Dark switching (`localStorage` + zero-flash pre-hydration script in `index.html`).
- **Thumb-Zone Mobile Dock**: Elevated circular amber **Scan** button flanked by **Generate** and **History**, 44px+ touch targets, 16px mobile inputs (preventing iOS zoom), `viewport-fit=cover` safe-area padding, and animated mobile history cards.
- **Fluid Motion Choreography**: Powered by `motion/react` (`MotionConfig reducedMotion="user"`) with spring-physics tab/filter pills, live toast notifications, and GPU-friendly transforms.
- **Local Scan History & CSV Export**: Search, filter (`All`, `Links`, `Wi-Fi`, `Contacts`, `Text & Data`), pin important scans (preserved across the 100-entry local cap), or export filtered results to CSV.
- **QR Code Studio**: Compose URL/Text, Wi-Fi, or vCard QR codes with configurable error correction (`L`, `M`, `Q`, `H`), contrast ink presets, PNG/SVG downloads, clipboard image copy, and round-trip **Test in Scanner** verification.

---

## Website Setup Guide

### 1. Prerequisites
- **Node.js** `v18+` (recommended `v20+` or `v22+`)
- **npm** (or `pnpm` / `bun`)
- A modern browser (Chrome, Edge, Safari, or Firefox) with camera access over `localhost` or `HTTPS`

### 2. Installation & Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start the development server on port 3000
npm run dev
```

Open **`http://localhost:3000`** in your browser.

### 3. Type-Check & Production Build

```bash
# Type-check all TypeScript files
npm run lint

# Build the optimized production bundle into dist/
npm run build

# Preview the production bundle locally
npm run preview
```

### 4. Camera Permissions & Environment Notes
- Browsers grant `navigator.mediaDevices.getUserMedia()` on `http://localhost` and `https://` origins.
- If camera permissions are denied or no webcam is attached, **Aperture QR** lets you seamlessly switch to **Image Upload**, **Drag & Drop**, **Clipboard Paste (`Ctrl+V`)**, or **Sample QR Verification**.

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
│   ├── aperture-qr-animated.svg          # Animated matte charcoal & amber scanner SVG
│   └── aperture-qr-workflow-animated.svg # Animated setup guide & mobile dock SVG
├── src/
│   ├── assets/images/                    # Preview images for Light & Dark modes
│   ├── components/
│   │   ├── ViewfinderDeck.tsx            # Live camera, zoom, torch, mirror & image dropzone
│   │   ├── PayloadInspector.tsx          # Structured parser details & safe action footer
│   │   ├── HistoryView.tsx               # Searchable scan log, pin controls & CSV export
│   │   └── GeneratorView.tsx             # QR Studio with PNG/SVG export & round-trip check
│   ├── types/
│   │   └── qr.ts                         # TypeScript definitions for payloads & scan records
│   ├── utils/
│   │   ├── clipboard.ts                  # Async Clipboard helper with execCommand fallback
│   │   ├── qrDecoder.ts                  # Multi-pass jsQR decoder & Web Audio decode chime
│   │   └── qrParser.ts                   # URL, Wi-Fi, vCard, OTP, Event, Geo & JSON parser
│   ├── App.tsx                           # App shell, Dark Mode, MotionConfig & shortcuts
│   └── index.css                         # Tailwind CSS v4 & @custom-variant dark setup
├── index.html                            # Fonts, viewport-fit=cover & pre-hydration theme
└── package.json
```

---

## Privacy

All camera frames, uploaded images, clipboard screenshots, scan history, and generated QR matrices are processed and stored **100% locally in your browser**. Nothing is transmitted to external servers.
