import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { QRLocation } from '../types/qr';

export interface DecodeResult {
  data: string;
  location: QRLocation;
  imageWidth: number;
  imageHeight: number;
}

export function decodeImageData(imageData: ImageData): DecodeResult | null {
  const code = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'attemptBoth',
  });

  if (!code || !code.data) return null;

  return {
    data: code.data,
    location: {
      topLeftCorner: code.location.topLeftCorner,
      topRightCorner: code.location.topRightCorner,
      bottomRightCorner: code.location.bottomRightCorner,
      bottomLeftCorner: code.location.bottomLeftCorner,
    },
    imageWidth: imageData.width,
    imageHeight: imageData.height,
  };
}

function scaleLocation(location: QRLocation, factor: number): QRLocation {
  return {
    topLeftCorner: { x: location.topLeftCorner.x * factor, y: location.topLeftCorner.y * factor },
    topRightCorner: { x: location.topRightCorner.x * factor, y: location.topRightCorner.y * factor },
    bottomRightCorner: { x: location.bottomRightCorner.x * factor, y: location.bottomRightCorner.y * factor },
    bottomLeftCorner: { x: location.bottomLeftCorner.x * factor, y: location.bottomLeftCorner.y * factor },
  };
}

export async function decodeImageFile(file: File | Blob): Promise<{
  result: DecodeResult | null;
  previewUrl: string;
  naturalWidth: number;
  naturalHeight: number;
}> {
  const previewUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to load image file.'));
      el.src = previewUrl;
    });

    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;

    if (!naturalWidth || !naturalHeight) {
      throw new Error('Image has zero dimensions.');
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }

    // Pass 1: Normalize very large images to ~1200px max dimension for fast, accurate detection
    const maxDim = Math.max(naturalWidth, naturalHeight);
    const scaleDown = maxDim > 1200 ? 1200 / maxDim : 1;
    const w1 = Math.max(1, Math.round(naturalWidth * scaleDown));
    const h1 = Math.max(1, Math.round(naturalHeight * scaleDown));

    canvas.width = w1;
    canvas.height = h1;
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w1, h1);
    ctx.drawImage(img, 0, 0, w1, h1);

    const imgData1 = ctx.getImageData(0, 0, w1, h1);
    const pass1 = decodeImageData(imgData1);
    if (pass1) {
      return {
        result: {
          ...pass1,
          location: scaleLocation(pass1.location, 1 / scaleDown),
          imageWidth: naturalWidth,
          imageHeight: naturalHeight,
        },
        previewUrl,
        naturalWidth,
        naturalHeight,
      };
    }

    // Pass 2: Full native resolution if image was downscaled
    if (scaleDown < 1 && maxDim <= 2800) {
      canvas.width = naturalWidth;
      canvas.height = naturalHeight;
      ctx.imageSmoothingEnabled = true;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, naturalWidth, naturalHeight);
      ctx.drawImage(img, 0, 0, naturalWidth, naturalHeight);
      const imgData2 = ctx.getImageData(0, 0, naturalWidth, naturalHeight);
      const pass2 = decodeImageData(imgData2);
      if (pass2) {
        return {
          result: pass2,
          previewUrl,
          naturalWidth,
          naturalHeight,
        };
      }
    }

    // Pass 3: Upscale small QR images (e.g. tiny icons < 300px)
    if (maxDim < 400) {
      const upFactor = 2;
      const w3 = naturalWidth * upFactor;
      const h3 = naturalHeight * upFactor;
      canvas.width = w3;
      canvas.height = h3;
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w3, h3);
      ctx.drawImage(img, 0, 0, w3, h3);
      const imgData3 = ctx.getImageData(0, 0, w3, h3);
      const pass3 = decodeImageData(imgData3);
      if (pass3) {
        return {
          result: {
            ...pass3,
            location: scaleLocation(pass3.location, 1 / upFactor),
            imageWidth: naturalWidth,
            imageHeight: naturalHeight,
          },
          previewUrl,
          naturalWidth,
          naturalHeight,
        };
      }
    }

    return {
      result: null,
      previewUrl,
      naturalWidth,
      naturalHeight,
    };
  } catch (err) {
    URL.revokeObjectURL(previewUrl);
    throw err;
  }
}

export async function renderQrPayloadToBlob(payload: string): Promise<Blob> {
  const canvas = document.createElement('canvas');
  await QRCode.toCanvas(canvas, payload, {
    width: 480,
    margin: 4,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to render QR canvas.'));
    }, 'image/png');
  });
}

let audioCtx: AudioContext | null = null;

export function playDecodeChime(): void {
  try {
    const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    if (!audioCtx) {
      audioCtx = new AudioContextCtor();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1174.66, now + 0.08);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  } catch {
    // Ignore audio errors on restricted environments
  }
}
