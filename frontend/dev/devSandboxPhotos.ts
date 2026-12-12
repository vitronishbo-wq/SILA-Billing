import aguaMineralUrl from '../../src/assets/images/sandbox_agua_mineral_1796915019564.jpg';
import oleoVegetalUrl from '../../src/assets/images/sandbox_oleo_vegetal_1796915018046.jpg';
import arrozSacoUrl from '../../src/assets/images/sandbox_arroz_saco_1796915018721.jpg';
import cafeGraoUrl from '../../src/assets/images/sandbox_cafe_grao_1796915021805.jpg';
import { DEV_SANDBOX_COMPANY_ID, isDevSandboxRuntime } from '../../src/core/devSandbox';
import { processProductPhoto, type ProductPhotoMimeType } from '../../src/core/productPhoto';
import { localDb } from '../../src/services/localStore';

interface SandboxPhotoAsset {
  productId: string;
  label: string;
  accentHex: string;
  assetUrl: string;
}

const SANDBOX_PHOTO_ASSETS: readonly SandboxPhotoAsset[] = [
  {
    productId: 'dev_prod_agua',
    label: 'AG',
    accentHex: '#0284c7',
    assetUrl: aguaMineralUrl,
  },
  {
    productId: 'dev_prod_oleo',
    label: 'OL',
    accentHex: '#d97706',
    assetUrl: oleoVegetalUrl,
  },
  {
    productId: 'dev_prod_arroz',
    label: 'AR',
    accentHex: '#059669',
    assetUrl: arrozSacoUrl,
  },
  {
    productId: 'dev_prod_cafe',
    label: 'CF',
    accentHex: '#78350f',
    assetUrl: cafeGraoUrl,
  },
];

async function buildFallbackCanvasBlob(
  label: string,
  accentHex: string
): Promise<{ blob: Blob; mimeType: ProductPhotoMimeType } | null> {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 320, 320);
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(160, 148, 72, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 160, 152);

  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          resolve(null);
          return;
        }
        resolve({ blob, mimeType: 'image/jpeg' });
      },
      'image/jpeg',
      0.88
    );
  });
}

export async function seedDevSandboxProductPhotos(options?: {
  force?: boolean;
}): Promise<number> {
  if (!isDevSandboxRuntime() || typeof window === 'undefined') {
    return 0;
  }

  const productIds = SANDBOX_PHOTO_ASSETS.map((a) => a.productId);
  const existingMap = options?.force
    ? new Map()
    : await localDb.getProductPhotosForIds(DEV_SANDBOX_COMPANY_ID, productIds);

  let seededCount = 0;
  for (const item of SANDBOX_PHOTO_ASSETS) {
    if (!options?.force && existingMap.has(item.productId)) {
      continue;
    }

    try {
      const response = await fetch(item.assetUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const rawBlob = await response.blob();
      const typedBlob =
        rawBlob.type && rawBlob.type.startsWith('image/')
          ? rawBlob
          : new Blob([await rawBlob.arrayBuffer()], { type: 'image/jpeg' });
      const processed = await processProductPhoto(typedBlob);
      const saved = await localDb.saveProductPhoto(
        DEV_SANDBOX_COMPANY_ID,
        item.productId,
        processed.blob,
        processed.mimeType,
        { sizePx: processed.sizePx, fitMode: processed.fitMode }
      );
      if (saved) seededCount += 1;
    } catch {
      const fallback = await buildFallbackCanvasBlob(item.label, item.accentHex).catch(() => null);
      if (fallback) {
        const saved = await localDb.saveProductPhoto(
          DEV_SANDBOX_COMPANY_ID,
          item.productId,
          fallback.blob,
          fallback.mimeType,
          { sizePx: 320, fitMode: 'contain' }
        );
        if (saved) seededCount += 1;
      }
    }
  }

  return seededCount;
}
