/**
 * SILA-Billing — Processamento Local-Only de Fotografias de Artigo (Touch)
 * - Aceita estritamente JPEG, PNG e WebP (<= 10 MB)
 * - Inspecciona cabeçalhos binários (primeiros 64 KB) antes de decodificar
 *   para bloquear resoluções extremas (> 6.000 px de lado ou > 25 MP) e cabeçalhos inválidos
 * - Apara automaticamente margens brancas/transparentes vazias em fotos de estúdio (sem cortar o produto)
 * - Redimensiona proporcionalmente no cliente via <canvas> até 320 px no lado maior (contain, sem faixas laterais extras)
 * - Exporta em WebP com fallback automático para JPEG (0 dependências externas)
 * - Nunca armazena na Cloud, SAF-T ou modelo Product
 */

export const PRODUCT_PHOTO_TARGET_SIZE = 320;
export const PRODUCT_PHOTO_MAX_INPUT_BYTES = 10 * 1024 * 1024; // 10 MiB
export const PRODUCT_PHOTO_HEADER_READ_BYTES = 64 * 1024; // 64 KiB
export const PRODUCT_PHOTO_MAX_SIDE_PX = 6000;
export const PRODUCT_PHOTO_MAX_PIXELS = 25_000_000; // 25 MP
export const PRODUCT_PHOTO_OUTPUT_QUALITY = 0.85;

export type ProductPhotoFitMode = 'contain' | 'crop';

export const UNSUPPORTED_OR_CORRUPT_IMAGE_ERROR =
  'Formato de imagem não suportado neste dispositivo ou ficheiro corrompido. Utilize JPG, PNG ou WebP.';

const ALLOWED_EXACT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_EXTENSION_RE = /\.(?:jpe?g|png|webp)$/i;

export type ProductPhotoMimeType = 'image/webp' | 'image/jpeg';
export type ProductPhotoSourceFormat = 'png' | 'jpeg' | 'webp';

export interface ProductPhotoFileMeta {
  type?: string;
  size?: number;
  name?: string;
}

export type ProductPhotoValidationResult =
  | { valid: true }
  | { valid: false; error: string };

export interface ImageHeaderDimensions {
  format: ProductPhotoSourceFormat;
  width: number;
  height: number;
}

export function buildProductPhotoKey(companyId: string, productId: string): string {
  return `${String(companyId || '').trim()}:${String(productId || '').trim()}`;
}

export function validateProductPhotoFile(
  file: ProductPhotoFileMeta | null | undefined
): ProductPhotoValidationResult {
  if (!file) {
    return { valid: false, error: 'Nenhum ficheiro de imagem selecionado.' };
  }

  const size = Number(file.size || 0);
  if (!Number.isFinite(size) || size <= 0) {
    return { valid: false, error: 'O ficheiro selecionado está vazio.' };
  }
  if (size > PRODUCT_PHOTO_MAX_INPUT_BYTES) {
    return {
      valid: false,
      error: 'Imagem demasiado grande. Escolha uma fotografia até 10 MB.',
    };
  }

  const rawType = String(file.type || '').trim().toLowerCase();
  const rawName = String(file.name || '').trim();

  if (rawType) {
    if (!ALLOWED_EXACT_MIME_TYPES.has(rawType)) {
      return {
        valid: false,
        error: 'Formato não suportado. Utilize JPG, PNG ou WebP.',
      };
    }
    return { valid: true };
  }

  // Fallback para seletores móveis que omitem file.type
  if (rawName && ALLOWED_EXTENSION_RE.test(rawName)) {
    return { valid: true };
  }

  return {
    valid: false,
    error: 'Formato inválido. Utilize uma fotografia JPG, PNG ou WebP.',
  };
}

export function validateImageDimensions(
  width: number,
  height: number
): ProductPhotoValidationResult {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return {
      valid: false,
      error: UNSUPPORTED_OR_CORRUPT_IMAGE_ERROR,
    };
  }
  if (width > PRODUCT_PHOTO_MAX_SIDE_PX || height > PRODUCT_PHOTO_MAX_SIDE_PX) {
    return {
      valid: false,
      error: `Resolução demasiado elevada (${Math.floor(width)}×${Math.floor(height)} px). O máximo permitido por lado é ${PRODUCT_PHOTO_MAX_SIDE_PX} px.`,
    };
  }
  if (width * height > PRODUCT_PHOTO_MAX_PIXELS) {
    return {
      valid: false,
      error: `Resolução demasiado elevada (${Math.floor(width)}×${Math.floor(height)} px). O máximo permitido é 25 MP.`,
    };
  }
  return { valid: true };
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  if (offset < 0 || offset + 2 > bytes.length) return -1;
  return (bytes[offset]! << 8) | bytes[offset + 1]!;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  if (offset < 0 || offset + 4 > bytes.length) return -1;
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  if (offset < 0 || offset + 2 > bytes.length) return -1;
  return bytes[offset]! | (bytes[offset + 1]! << 8);
}

function readUint24LE(bytes: Uint8Array, offset: number): number {
  if (offset < 0 || offset + 3 > bytes.length) return -1;
  return bytes[offset]! | (bytes[offset + 1]! << 8) | (bytes[offset + 2]! << 16);
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  if (offset < 0 || offset + 4 > bytes.length) return -1;
  return (
    (bytes[offset]! |
      (bytes[offset + 1]! << 8) |
      (bytes[offset + 2]! << 16) |
      (bytes[offset + 3]! << 24)) >>>
    0
  );
}

function matchAscii(bytes: Uint8Array, offset: number, ascii: string): boolean {
  if (offset < 0 || offset + ascii.length > bytes.length) return false;
  for (let i = 0; i < ascii.length; i += 1) {
    if (bytes[offset + i] !== ascii.charCodeAt(i)) return false;
  }
  return true;
}

export function extractImageHeaderDimensions(
  bytes: Uint8Array
): ImageHeaderDimensions | null {
  if (!(bytes instanceof Uint8Array) || bytes.length < 12) return null;

  // 1. PNG: assinatura 8B + chunk IHDR (length 4B + "IHDR" 4B + width 4B + height 4B)
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    const ihdrLength = readUint32BE(bytes, 8);
    if (ihdrLength < 8 || !matchAscii(bytes, 12, 'IHDR')) return null;
    const width = readUint32BE(bytes, 16);
    const height = readUint32BE(bytes, 20);
    if (width < 0 || height < 0) return null;
    return { format: 'png', width, height };
  }

  // 2. WebP: RIFF....WEBP + chunk VP8 / VP8L / VP8X
  if (bytes.length >= 16 && matchAscii(bytes, 0, 'RIFF') && matchAscii(bytes, 8, 'WEBP')) {
    if (matchAscii(bytes, 12, 'VP8 ')) {
      if (bytes.length < 30) return null;
      // Keyframe bit (bit 0 de frame tag = 0) + código de arranque VP8 (9D 01 2A)
      if (
        (bytes[20]! & 0x01) !== 0 ||
        bytes[23] !== 0x9d ||
        bytes[24] !== 0x01 ||
        bytes[25] !== 0x2a
      ) {
        return null;
      }
      const rawW = readUint16LE(bytes, 26);
      const rawH = readUint16LE(bytes, 28);
      if (rawW < 0 || rawH < 0) return null;
      return {
        format: 'webp',
        width: rawW & 0x3fff,
        height: rawH & 0x3fff,
      };
    }

    if (matchAscii(bytes, 12, 'VP8L')) {
      if (bytes.length < 25 || bytes[20] !== 0x2f) return null;
      const bits = readUint32LE(bytes, 21);
      if (bits < 0) return null;
      return {
        format: 'webp',
        width: (bits & 0x3fff) + 1,
        height: ((bits >>> 14) & 0x3fff) + 1,
      };
    }

    if (matchAscii(bytes, 12, 'VP8X')) {
      if (bytes.length < 30) return null;
      const wMinus1 = readUint24LE(bytes, 24);
      const hMinus1 = readUint24LE(bytes, 27);
      if (wMinus1 < 0 || hMinus1 < 0) return null;
      return {
        format: 'webp',
        width: wMinus1 + 1,
        height: hMinus1 + 1,
      };
    }

    return null;
  }

  // 3. JPEG: FF D8 + segmentos até SOFn
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let pos = 2;
    while (pos + 1 < bytes.length) {
      if (bytes[pos] !== 0xff) return null;
      while (pos < bytes.length && bytes[pos] === 0xff) {
        pos += 1;
      }
      if (pos >= bytes.length) return null;
      const marker = bytes[pos]!;
      pos += 1;

      if (marker === 0x00) return null;
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) {
        return null;
      }

      const segLen = readUint16BE(bytes, pos);
      if (segLen < 2 || pos + segLen > bytes.length) return null;

      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);

      if (isSof) {
        if (segLen < 7 || pos + 7 > bytes.length) return null;
        const height = readUint16BE(bytes, pos + 3);
        const width = readUint16BE(bytes, pos + 5);
        if (width < 0 || height < 0) return null;
        return { format: 'jpeg', width, height };
      }

      pos += segLen;
    }
    return null;
  }

  return null;
}

export async function inspectAndValidateImageHeader(
  file: Blob
): Promise<ImageHeaderDimensions> {
  const headSlice = file.slice(0, PRODUCT_PHOTO_HEADER_READ_BYTES);
  const buffer = await headSlice.arrayBuffer();
  const header = extractImageHeaderDimensions(new Uint8Array(buffer));
  if (!header) {
    throw new Error(UNSUPPORTED_OR_CORRUPT_IMAGE_ERROR);
  }
  const dimCheck = validateImageDimensions(header.width, header.height);
  if (!dimCheck.valid) {
    throw new Error(dimCheck.error);
  }
  return header;
}

export interface ContainDrawRect {
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

export interface SourceCropBounds {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export function computeContainRect(
  srcWidth: number,
  srcHeight: number,
  targetSize = PRODUCT_PHOTO_TARGET_SIZE
): ContainDrawRect {
  const w = Math.max(1, Math.floor(srcWidth));
  const h = Math.max(1, Math.floor(srcHeight));
  const size = Math.max(1, Math.floor(targetSize));
  const scale = Math.min(size / w, size / h);
  const dw = Math.max(1, Math.round(w * scale));
  const dh = Math.max(1, Math.round(h * scale));
  const dx = Math.floor((size - dw) / 2);
  const dy = Math.floor((size - dh) / 2);
  return { dx, dy, dw, dh };
}

export function computeProportionalFitSize(
  srcWidth: number,
  srcHeight: number,
  maxSide = PRODUCT_PHOTO_TARGET_SIZE
): { width: number; height: number } {
  const w = Math.max(1, Math.floor(srcWidth));
  const h = Math.max(1, Math.floor(srcHeight));
  const limit = Math.max(1, Math.floor(maxSide));
  const scale = Math.min(limit / w, limit / h);
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

function isNearWhiteOrTransparentPixel(
  rgba: Uint8ClampedArray,
  offset: number
): boolean {
  const a = rgba[offset + 3] ?? 0;
  if (a <= 18) return true;
  const r = rgba[offset] ?? 0;
  const g = rgba[offset + 1] ?? 0;
  const b = rgba[offset + 2] ?? 0;
  const minC = Math.min(r, g, b);
  const maxC = Math.max(r, g, b);
  return minC >= 240 && maxC - minC <= 14;
}

export function detectNonBackgroundBounds(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): SourceCropBounds {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  if (w < 8 || h < 8 || rgba.length < w * h * 4) {
    return { sx: 0, sy: 0, sw: w, sh: h };
  }

  // Só apara automaticamente quando a borda externa da foto for maioritariamente branca/transparente
  let borderTotal = 0;
  let borderBg = 0;
  for (let x = 0; x < w; x += 1) {
    borderTotal += 2;
    if (isNearWhiteOrTransparentPixel(rgba, x * 4)) borderBg += 1;
    if (isNearWhiteOrTransparentPixel(rgba, ((h - 1) * w + x) * 4)) borderBg += 1;
  }
  for (let y = 1; y < h - 1; y += 1) {
    borderTotal += 2;
    if (isNearWhiteOrTransparentPixel(rgba, y * w * 4)) borderBg += 1;
    if (isNearWhiteOrTransparentPixel(rgba, (y * w + (w - 1)) * 4)) borderBg += 1;
  }
  if (borderTotal === 0 || borderBg / borderTotal < 0.85) {
    return { sx: 0, sy: 0, sw: w, sh: h };
  }

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y += 1) {
    const rowOffset = y * w * 4;
    for (let x = 0; x < w; x += 1) {
      if (!isNearWhiteOrTransparentPixel(rgba, rowOffset + x * 4)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (minX > maxX || minY > maxY) {
    return { sx: 0, sy: 0, sw: w, sh: h };
  }

  const trimmedW = maxX - minX + 1;
  const trimmedH = maxY - minY + 1;
  if (trimmedW < w * 0.08 || trimmedH < h * 0.08) {
    return { sx: 0, sy: 0, sw: w, sh: h };
  }
  if (trimmedW >= w * 0.96 && trimmedH >= h * 0.96) {
    return { sx: 0, sy: 0, sw: w, sh: h };
  }

  const pad = Math.max(1, Math.round(Math.max(trimmedW, trimmedH) * 0.02));
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const ex = Math.min(w, maxX + 1 + pad);
  const ey = Math.min(h, maxY + 1 + pad);
  return {
    sx,
    sy,
    sw: Math.max(1, ex - sx),
    sh: Math.max(1, ey - sy),
  };
}

function resolveTrimmedSourceRect(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number
): SourceCropBounds {
  const full: SourceCropBounds = { sx: 0, sy: 0, sw: srcWidth, sh: srcHeight };
  try {
    const inspectSize = computeProportionalFitSize(srcWidth, srcHeight, 480);
    const inspectCanvas = document.createElement('canvas');
    inspectCanvas.width = inspectSize.width;
    inspectCanvas.height = inspectSize.height;
    const inspectCtx = inspectCanvas.getContext('2d');
    if (!inspectCtx || typeof inspectCtx.getImageData !== 'function') {
      return full;
    }
    inspectCtx.clearRect(0, 0, inspectSize.width, inspectSize.height);
    inspectCtx.drawImage(
      source,
      0,
      0,
      srcWidth,
      srcHeight,
      0,
      0,
      inspectSize.width,
      inspectSize.height
    );
    const imgData = inspectCtx.getImageData(
      0,
      0,
      inspectSize.width,
      inspectSize.height
    );
    const bounds = detectNonBackgroundBounds(
      imgData.data,
      inspectSize.width,
      inspectSize.height
    );
    if (
      bounds.sx === 0 &&
      bounds.sy === 0 &&
      bounds.sw === inspectSize.width &&
      bounds.sh === inspectSize.height
    ) {
      return full;
    }
    const scaleX = srcWidth / inspectSize.width;
    const scaleY = srcHeight / inspectSize.height;
    const sx = Math.max(0, Math.floor(bounds.sx * scaleX));
    const sy = Math.max(0, Math.floor(bounds.sy * scaleY));
    const sw = Math.min(srcWidth - sx, Math.max(1, Math.round(bounds.sw * scaleX)));
    const sh = Math.min(srcHeight - sy, Math.max(1, Math.round(bounds.sh * scaleY)));
    return { sx, sy, sw, sh };
  } catch {
    return full;
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: ProductPhotoMimeType,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      if (typeof canvas.toBlob !== 'function') {
        resolve(null);
        return;
      }
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

async function decodeImageSource(file: Blob): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error(UNSUPPORTED_OR_CORRUPT_IMAGE_ERROR);
    }
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      cleanup: () => {
        try {
          bitmap.close();
        } catch {
          // ignore
        }
      },
    };
  }

  if (
    typeof Image === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    throw new Error('Navegador sem suporte para processamento de imagem.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(UNSUPPORTED_OR_CORRUPT_IMAGE_ERROR));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // ignore
        }
      },
    };
  } catch (err) {
    try {
      URL.revokeObjectURL(objectUrl);
    } catch {
      // ignore
    }
    throw err;
  }
}

export async function processProductPhoto(file: File | Blob): Promise<{
  blob: Blob;
  mimeType: ProductPhotoMimeType;
  sizePx: number;
  fitMode: ProductPhotoFitMode;
}> {
  const check = validateProductPhotoFile({
    type: file.type,
    size: file.size,
    name: file instanceof File ? file.name : undefined,
  });
  if (!check.valid) {
    throw new Error(check.error);
  }

  // Inspecciona apenas os primeiros 64 KB antes de abrir o decoder completo
  await inspectAndValidateImageHeader(file);

  if (typeof document === 'undefined') {
    throw new Error('Processamento visual disponível apenas no navegador.');
  }

  const decoded = await decodeImageSource(file);
  try {
    const postDecodeCheck = validateImageDimensions(decoded.width, decoded.height);
    if (!postDecodeCheck.valid) {
      throw new Error(postDecodeCheck.error);
    }

    const srcRect = resolveTrimmedSourceRect(
      decoded.source,
      decoded.width,
      decoded.height
    );
    const outSize = computeProportionalFitSize(
      srcRect.sw,
      srcRect.sh,
      PRODUCT_PHOTO_TARGET_SIZE
    );
    const canvas = document.createElement('canvas');
    canvas.width = outSize.width;
    canvas.height = outSize.height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contexto gráfico indisponível neste dispositivo.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outSize.width, outSize.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      decoded.source,
      srcRect.sx,
      srcRect.sy,
      srcRect.sw,
      srcRect.sh,
      0,
      0,
      outSize.width,
      outSize.height
    );

    const webpBlob = await canvasToBlob(
      canvas,
      'image/webp',
      PRODUCT_PHOTO_OUTPUT_QUALITY
    );
    if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size > 0) {
      return {
        blob: webpBlob,
        mimeType: 'image/webp',
        sizePx: PRODUCT_PHOTO_TARGET_SIZE,
        fitMode: 'contain',
      };
    }

    const jpegBlob = await canvasToBlob(
      canvas,
      'image/jpeg',
      PRODUCT_PHOTO_OUTPUT_QUALITY
    );
    if (jpegBlob && jpegBlob.size > 0) {
      return {
        blob: jpegBlob,
        mimeType: 'image/jpeg',
        sizePx: PRODUCT_PHOTO_TARGET_SIZE,
        fitMode: 'contain',
      };
    }

    throw new Error('Não foi possível comprimir a fotografia selecionada.');
  } finally {
    decoded.cleanup();
  }
}
