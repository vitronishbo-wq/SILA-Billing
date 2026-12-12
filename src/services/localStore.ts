import {
  createDefaultSettingsForCompany,
  createDirectCustomerForCompany,
  createSeedInvoice,
  createStarterProductsForCompany,
  INITIAL_CUSTOMERS,
  INITIAL_PRODUCTS,
  JAIMONA_INITIAL_COMPANY,
  UNASSIGNED_TENANT_RECORD,
} from '../core/seedData';
import {
  evaluateCompanyMasterCompleteness,
  validateAngolaIban,
  validateLogoDataUrl,
} from '../core/companyValidator';
import {
  buildDefaultCompanyRoles,
  formatRoleLabelPt,
  hashMemberPin,
  normalizeLegacyMember,
  resolveMemberBaseRole,
  resolveMemberStatus,
} from '../core/rbac';
import {
  buildDevSandboxDataset,
  DEV_SANDBOX_COMPANY_ID,
  DEV_SANDBOX_PIN_SEED_VERSION,
  DEV_SANDBOX_TEST_PINS,
  DEV_SANDBOX_UNIFIED_PIN,
  type DevSandboxRuntimeOverride,
  isDevSandboxCompany,
  isDevSandboxRuntime,
} from '../core/devSandbox';
import { seriesStorage } from '../core/seriesManager';
import { generateUniqueEntityId } from '../core/terminalId';
import {
  buildProductPhotoKey,
  type ProductPhotoMimeType,
} from '../core/productPhoto';
import {
  ANON_TRIAL_LOCALSTORAGE_KEY,
  ANON_TRIAL_META_KEY,
  AnonymousTerminalTrialRecord,
  canStartAdditionalCompanyOnTerminal,
  maxIsoTimestamp,
  mergeTerminalTrialRecords,
  minIsoTimestamp,
  readTerminalTrialFromLocalStorage,
  writeTerminalTrialToLocalStorage,
} from '../core/anonymousTrial';
import {
  AgtOperationEnvironment,
  AngolaLegalNature,
  AngolaTaxRegime,
  AngolaTaxTerritory,
  AppSettings,
  CartDraftItem,
  CashMovement,
  CashSession,
  CommittedCheckoutOpRecord,
  CompanyMember,
  CompanyProfile,
  CompanyRecord,
  CompanyRole,
  CompanyRoleDefinition,
  createDefaultEstablishmentForCompany,
  Customer,
  DEFAULT_SETTINGS,
  DEFAULT_WAREHOUSE_ID,
  DocumentFormat,
  DocumentType,
  EstablishmentRecord,
  getDirectCustomerIdForCompany,
  inferAngolanProvinceFromText,
  InvoiceRecord,
  isJaimonaOwnerEmail,
  isPlatformAdminEmail,
  JAIMONA_COMPANY,
  JAIMONA_COMPANY_ID,
  JAIMONA_OWNER_EMAIL,
  normalizeCompanyNif,
  PaymentMethod,
  PaymentSplit,
  Product,
  PurchaseRecord,
  resolveEstablishmentLocality,
  SecurityAuditEntry,
  StockMovement,
  Supplier,
  SuspendedSale,
  SyncBaselineMap,
  SyncConflictRecord,
  SyncQueueEntry,
  validateCompanyNif,
  VITRONIS_INSTITUTIONAL,
  WarehouseRecord,
} from '../core/types';

export interface PosWorkspaceDraft {
  companyId?: string;
  activeModule:
    | 'NEW_POS'
    | 'NEW_A4'
    | 'CASH'
    | 'CUSTOMERS'
    | 'PRODUCTS'
    | 'PURCHASES'
    | 'FINANCE'
    | 'INDICATORS'
    | 'HISTORY'
    | 'ACCOUNTANT'
    | 'SETTINGS'
    | 'SYNC';
  previewFormat: DocumentFormat;
  cart: CartDraftItem[];
  selectedCustomerId: string;
  docType: DocumentType;
  paymentMethod: PaymentMethod;
  amountReceivedInput: string;
  globalDiscountPct?: number;
  transferReference?: string;
  paymentSplits?: PaymentSplit[];
  notes: string;
  cashier: string;
  operator: string;
  updatedAtIso: string;
}

export interface PreMulticompanySnapshot {
  capturedAtIso: string;
  products: Product[];
  customers: Customer[];
  invoices: InvoiceRecord[];
  settings: AppSettings | null;
  posDraft: PosWorkspaceDraft | null;
}

export interface WorkspaceViewerIdentity {
  uid?: string | null;
  email?: string | null;
  supportCompanyId?: string | null;
}

export interface CompanyWorkspaceBundle {
  activeCompany: CompanyRecord;
  companies: CompanyRecord[];
  members: CompanyMember[];
  roles: CompanyRoleDefinition[];
  securityAuditLogs: SecurityAuditEntry[];
  products: Product[];
  customers: Customer[];
  invoices: InvoiceRecord[];
  cashSessions: CashSession[];
  cashMovements: CashMovement[];
  stockMovements: StockMovement[];
  suppliers: Supplier[];
  purchases: PurchaseRecord[];
  settings: AppSettings;
  posDraft: PosWorkspaceDraft | null;
  hasPreMigrationBackup: boolean;
  requiresCompanyOnboarding?: boolean;
  terminalAnonTrial?: AnonymousTerminalTrialRecord | null;
}

export interface LocalProductPhotoRecord {
  id: string; // `${companyId}:${productId}`
  companyId: string;
  productId: string;
  blob: Blob;
  mimeType: ProductPhotoMimeType;
  sizePx?: number;
  fitMode?: 'contain' | 'crop';
  updatedAtIso: string;
}

export function resolveProductPhotoVariant(
  record: Pick<LocalProductPhotoRecord, 'fitMode' | 'sizePx'> | null | undefined
): 'contain_320' | 'contain_192' | 'legacy_96' {
  if (record && record.fitMode === 'contain') {
    return (record.sizePx ?? 0) >= 320 ? 'contain_320' : 'contain_192';
  }
  return 'legacy_96';
}

export interface RegisterCompanyInput {
  legalName: string;
  shortName: string;
  nif: string;
  address?: string;
  municipality?: string;
  province?: string;
  cityCountry?: string;
  postalCode?: string;
  phone?: string;
  mobile?: string;
  whatsapp?: string;
  email?: string;
  billingEmail?: string;
  website?: string;
  tagline?: string;
  legalNature?: AngolaLegalNature;
  cae?: string;
  commercialRegistry?: string;
  shareCapital?: string;
  taxRegime: AngolaTaxRegime;
  taxOffice?: string;
  taxEntity?: string;
  specialTaxTerritory?: AngolaTaxTerritory;
  agtEnvironment?: AgtOperationEnvironment;
  logoUrl?: string;
  bankName1?: string;
  iban1?: string;
  legalRepresentativeName?: string;
  accountantName?: string;
  establishments?: EstablishmentRecord[];
  warehouses?: WarehouseRecord[];
  ownerUid?: string;
  ownerEmail?: string;
  ownerDisplayName?: string;
  hasVerifiedGoogleAuth?: boolean;
  copyStarterCatalog?: boolean;
  termsAccepted?: boolean;
}

export function normalizeCompanyMasterProfile(profile: CompanyProfile): CompanyProfile {
  const existingEstablishments = Array.isArray(profile.establishments)
    ? profile.establishments.filter((e) => e && e.id && e.code && e.name)
    : [];
  const defaultEst = createDefaultEstablishmentForCompany(profile);
  const establishments =
    existingEstablishments.length > 0 ? existingEstablishments : [defaultEst];

  const defaultEstablishmentId =
    establishments.find((e) => e.id === profile.defaultEstablishmentId)?.id ||
    establishments.find((e) => e.isHeadquarters && e.active)?.id ||
    establishments.find((e) => e.active)?.id ||
    establishments[0]!.id;

  const existingWarehouses = Array.isArray(profile.warehouses)
    ? profile.warehouses.filter((w) => w && w.id && w.code && w.name)
    : [];
  const warehouses: WarehouseRecord[] =
    existingWarehouses.length > 0
      ? existingWarehouses
      : [
          {
            id: DEFAULT_WAREHOUSE_ID,
            code: 'ARM-01',
            name: 'Armazém Principal',
            establishmentId: defaultEstablishmentId,
            address: profile.address || 'Angola',
            active: true,
          },
        ];

  return {
    ...profile,
    taxRegime: profile.taxRegime || 'GERAL',
    agtEnvironment: profile.agtEnvironment || 'SIMULACAO',
    country: profile.country || 'AO',
    establishments,
    warehouses,
    defaultEstablishmentId,
  };
}

const DB_NAME = 'sila_billing_idb_v1';

interface StoreSchemaSpec {
  name: string;
  keyPath: 'id' | 'key';
  indexes: Array<{ name: string; keyPath: string; unique: boolean }>;
}

const REQUIRED_SCHEMA: StoreSchemaSpec[] = [
  {
    name: 'products',
    keyPath: 'id',
    indexes: [{ name: 'by_company', keyPath: 'companyId', unique: false }],
  },
  {
    name: 'customers',
    keyPath: 'id',
    indexes: [{ name: 'by_company', keyPath: 'companyId', unique: false }],
  },
  {
    name: 'invoices',
    keyPath: 'id',
    indexes: [{ name: 'by_company', keyPath: 'companyId', unique: false }],
  },
  {
    name: 'meta',
    keyPath: 'key',
    indexes: [],
  },
  {
    name: 'companies',
    keyPath: 'id',
    // unique: false evita ConstraintError que abortaria toda a transação onupgradeneeded
    // caso existam registos legados parciais; a unicidade de NIF é garantida na aplicação + Cloud.
    indexes: [{ name: 'by_normalized_nif', keyPath: 'normalizedNif', unique: false }],
  },
  {
    name: 'company_members',
    keyPath: 'id',
    indexes: [{ name: 'by_company', keyPath: 'companyId', unique: false }],
  },
  {
    name: 'sync_queue',
    keyPath: 'id',
    indexes: [{ name: 'by_company', keyPath: 'companyId', unique: false }],
  },
  {
    name: 'cash_sessions',
    keyPath: 'id',
    indexes: [{ name: 'by_company', keyPath: 'companyId', unique: false }],
  },
  {
    name: 'cash_movements',
    keyPath: 'id',
    indexes: [{ name: 'by_company', keyPath: 'companyId', unique: false }],
  },
  {
    name: 'stock_movements',
    keyPath: 'id',
    indexes: [{ name: 'by_company', keyPath: 'companyId', unique: false }],
  },
  {
    name: 'suppliers',
    keyPath: 'id',
    indexes: [{ name: 'by_company', keyPath: 'companyId', unique: false }],
  },
  {
    name: 'purchases',
    keyPath: 'id',
    indexes: [{ name: 'by_company', keyPath: 'companyId', unique: false }],
  },
  {
    name: 'company_roles',
    keyPath: 'id',
    indexes: [{ name: 'by_company', keyPath: 'companyId', unique: false }],
  },
  {
    name: 'security_audit_logs',
    keyPath: 'id',
    indexes: [{ name: 'by_company', keyPath: 'companyId', unique: false }],
  },
  {
    name: 'product_photos',
    keyPath: 'id',
    indexes: [
      { name: 'by_company', keyPath: 'companyId', unique: false },
      { name: 'by_product', keyPath: 'productId', unique: false },
    ],
  },
];

let activeDb: IDBDatabase | null = null;
let openingPromise: Promise<IDBDatabase> | null = null;
let orphanRecordsChecked = false;

function attachDbLifecycle(db: IDBDatabase): IDBDatabase {
  db.onversionchange = () => {
    try {
      db.close();
    } catch {
      // Ignora erro ao fechar conexão obsoleta
    }
    if (activeDb === db) {
      activeDb = null;
      openingPromise = null;
    }
  };
  db.onclose = () => {
    if (activeDb === db) {
      activeDb = null;
      openingPromise = null;
    }
  };
  return db;
}

function applyRequiredSchema(db: IDBDatabase, tx: IDBTransaction): void {
  for (const spec of REQUIRED_SCHEMA) {
    let store: IDBObjectStore;
    if (!db.objectStoreNames.contains(spec.name)) {
      store = db.createObjectStore(spec.name, { keyPath: spec.keyPath });
    } else {
      store = tx.objectStore(spec.name);
    }

    for (const idx of spec.indexes) {
      if (!store.indexNames.contains(idx.name)) {
        try {
          store.createIndex(idx.name, idx.keyPath, { unique: idx.unique });
        } catch (err) {
          console.warn(`[SILA-IDB] Aviso ao criar índice ${spec.name}.${idx.name}:`, err);
        }
      }
    }
  }
}

function hasCompleteSchema(db: IDBDatabase): boolean {
  for (const spec of REQUIRED_SCHEMA) {
    if (!db.objectStoreNames.contains(spec.name)) {
      return false;
    }
  }
  try {
    const storeNames = REQUIRED_SCHEMA.map((s) => s.name);
    const tx = db.transaction(storeNames, 'readonly');
    for (const spec of REQUIRED_SCHEMA) {
      const store = tx.objectStore(spec.name);
      for (const idx of spec.indexes) {
        if (!store.indexNames.contains(idx.name)) {
          return false;
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

function openWithoutVersion(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME);
    req.onupgradeneeded = () => {
      const db = req.result;
      const tx = req.transaction;
      if (tx) {
        applyRequiredSchema(db, tx);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Falha ao abrir base local IndexedDB.'));
  });
}

function openWithUpgrade(targetVersion: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const blockTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      // Outra aba antiga bloqueou o upgrade: reabre na versão atual para manter gravações operacionais
      openWithoutVersion().then(resolve).catch(reject);
    }, 1800);

    const req = indexedDB.open(DB_NAME, targetVersion);

    req.onupgradeneeded = () => {
      const db = req.result;
      const tx = req.transaction;
      if (tx) {
        applyRequiredSchema(db, tx);
      }
    };

    req.onblocked = () => {
      console.warn(
        '[SILA-IDB] Atualização de schema aguarda fecho de outra aba; fallback seguro ativo.'
      );
    };

    req.onsuccess = () => {
      clearTimeout(blockTimer);
      if (settled) {
        try {
          req.result.close();
        } catch {
          // ignore
        }
        return;
      }
      settled = true;
      resolve(req.result);
    };

    req.onerror = () => {
      clearTimeout(blockTimer);
      if (settled) return;
      settled = true;
      // Se outra aba subiu a versão em paralelo (VersionError), reabre dinamicamente sem versão fixa
      openWithoutVersion().then(resolve).catch(reject);
    };
  });
}

async function flushFallbackStoresIfReady(db: IDBDatabase): Promise<void> {
  if (!db.objectStoreNames.contains('meta')) return;
  const fallbackStoreNames = [
    'companies',
    'company_members',
    'company_roles',
    'security_audit_logs',
    'sync_queue',
    'cash_sessions',
    'cash_movements',
    'stock_movements',
    'suppliers',
    'purchases',
  ];

  for (const storeName of fallbackStoreNames) {
    if (!db.objectStoreNames.contains(storeName)) continue;
    const fallbackKey = `__fallback_store_${storeName}`;

    const existingFallback = await new Promise<{ key: string; value: Array<Record<string, unknown>> } | undefined>(
      (resolve) => {
        try {
          const tx = db.transaction('meta', 'readonly');
          const req = tx.objectStore('meta').get(fallbackKey);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(undefined);
        } catch {
          resolve(undefined);
        }
      }
    );

    if (existingFallback?.value && Array.isArray(existingFallback.value) && existingFallback.value.length > 0) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction([storeName, 'meta'], 'readwrite');
          const targetStore = tx.objectStore(storeName);
          for (const item of existingFallback.value) {
            if (item && typeof item === 'object' && 'id' in item) {
              targetStore.put(item);
            }
          }
          tx.objectStore('meta').delete(fallbackKey);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  }
}

async function openDbInternal(): Promise<IDBDatabase> {
  const probedDb = await openWithoutVersion();

  if (hasCompleteSchema(probedDb)) {
    attachDbLifecycle(probedDb);
    activeDb = probedDb;
    await flushFallbackStoresIfReady(probedDb);
    return probedDb;
  }

  const nextVersion = Math.max(1, probedDb.version) + 1;
  try {
    probedDb.close();
  } catch {
    // ignore
  }

  const upgradedDb = await openWithUpgrade(nextVersion);
  attachDbLifecycle(upgradedDb);
  activeDb = upgradedDb;
  await flushFallbackStoresIfReady(upgradedDb);
  return upgradedDb;
}

function openDb(): Promise<IDBDatabase> {
  if (activeDb) {
    return Promise.resolve(activeDb);
  }
  if (!openingPromise) {
    openingPromise = openDbInternal().catch((err) => {
      activeDb = null;
      openingPromise = null;
      throw err;
    });
  }
  return openingPromise;
}

function resetCachedDb(): void {
  if (activeDb) {
    try {
      activeDb.close();
    } catch {
      // ignore
    }
  }
  activeDb = null;
  openingPromise = null;
}

async function withDbRetry<T>(operation: (db: IDBDatabase) => Promise<T>): Promise<T> {
  try {
    const db = await openDb();
    return await operation(db);
  } catch (err) {
    const errName = err instanceof DOMException ? err.name : (err as { name?: string })?.name || '';
    if (
      errName === 'InvalidStateError' ||
      errName === 'VersionError' ||
      errName === 'TransactionInactiveError'
    ) {
      resetCachedDb();
      const freshDb = await openDb();
      return await operation(freshDb);
    }
    throw err;
  }
}

function readFallbackListFromMeta<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  if (!db.objectStoreNames.contains('meta')) return Promise.resolve([]);
  const fallbackKey = `__fallback_store_${storeName}`;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('meta', 'readonly');
    const req = tx.objectStore('meta').get(fallbackKey);
    req.onsuccess = () => {
      const entry = req.result as { key: string; value?: T[] } | undefined;
      resolve(Array.isArray(entry?.value) ? entry!.value : []);
    };
    req.onerror = () => reject(req.error);
  });
}

async function writeFallbackListToMeta<T>(
  db: IDBDatabase,
  storeName: string,
  items: T[]
): Promise<void> {
  if (!db.objectStoreNames.contains('meta')) return;
  const fallbackKey = `__fallback_store_${storeName}`;
  return new Promise((resolve, reject) => {
    const tx = db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put({ key: fallbackKey, value: items });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  return withDbRetry(async (db) => {
    if (!db.objectStoreNames.contains(storeName)) {
      return readFallbackListFromMeta<T>(db, storeName);
    }
    return new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) || []);
      req.onerror = () => reject(req.error);
    });
  });
}

async function getAllByCompanyIndex<T extends { companyId?: string }>(
  storeName: string,
  companyId: string
): Promise<T[]> {
  return withDbRetry(async (db) => {
    if (!db.objectStoreNames.contains(storeName)) {
      const fallbackRows = await readFallbackListFromMeta<T>(db, storeName);
      return fallbackRows.filter((r) => (r.companyId || JAIMONA_COMPANY_ID) === companyId);
    }
    return new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      if (store.indexNames.contains('by_company') && companyId !== JAIMONA_COMPANY_ID) {
        const idx = store.index('by_company');
        const req = idx.getAll(IDBKeyRange.only(companyId));
        req.onsuccess = () => resolve((req.result as T[]) || []);
        req.onerror = () => reject(req.error);
        return;
      }
      // Para JAIMONA ou caso o índice ainda não exista, lê todos e inclui registos legados sem companyId
      const fallbackReq = store.getAll();
      fallbackReq.onsuccess = () => {
        const rows = ((fallbackReq.result as T[]) || []).filter(
          (r) => (r.companyId || JAIMONA_COMPANY_ID) === companyId
        );
        resolve(rows);
      };
      fallbackReq.onerror = () => reject(fallbackReq.error);
    });
  });
}

async function getFromStore<T>(storeName: string, key: string): Promise<T | undefined> {
  return withDbRetry(async (db) => {
    if (!db.objectStoreNames.contains(storeName)) {
      const list = await readFallbackListFromMeta<Record<string, unknown>>(db, storeName);
      const keyProp = storeName === 'meta' ? 'key' : 'id';
      return (list.find((item) => item[keyProp] === key) as T | undefined) || undefined;
    }
    return new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  });
}

async function putInStore<T>(storeName: string, record: T): Promise<void> {
  return withDbRetry(async (db) => {
    if (!db.objectStoreNames.contains(storeName)) {
      const keyProp = storeName === 'meta' ? 'key' : 'id';
      const recObj = record as unknown as Record<string, unknown>;
      const recKey = recObj[keyProp];
      const list = await readFallbackListFromMeta<Record<string, unknown>>(db, storeName);
      const filtered = list.filter((item) => item[keyProp] !== recKey);
      filtered.push(recObj);
      await writeFallbackListToMeta(db, storeName, filtered);
      return;
    }
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error(`Erro ao gravar em ${storeName}.`));
      tx.onabort = () => reject(tx.error || new Error(`Transação abortada em ${storeName}.`));
    });
  });
}

async function deleteFromStore(storeName: string, id: string): Promise<void> {
  return withDbRetry(async (db) => {
    if (!db.objectStoreNames.contains(storeName)) {
      const keyProp = storeName === 'meta' ? 'key' : 'id';
      const list = await readFallbackListFromMeta<Record<string, unknown>>(db, storeName);
      const filtered = list.filter((item) => item[keyProp] !== id);
      await writeFallbackListToMeta(db, storeName, filtered);
      return;
    }
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error(`Erro ao remover de ${storeName}.`));
      tx.onabort = () => reject(tx.error || new Error(`Remoção abortada em ${storeName}.`));
    });
  });
}

const IDB_BATCH_CHUNK_SIZE = 500;

async function putBatchInStore<T>(storeName: string, records: T[]): Promise<void> {
  if (!records || records.length === 0) return;
  return withDbRetry(async (db) => {
    if (!db.objectStoreNames.contains(storeName)) {
      const keyProp = storeName === 'meta' ? 'key' : 'id';
      const existing = await readFallbackListFromMeta<Record<string, unknown>>(db, storeName);
      const map = new Map<unknown, Record<string, unknown>>();
      for (const item of existing) {
        map.set(item[keyProp], item);
      }
      for (const rec of records) {
        const recObj = rec as unknown as Record<string, unknown>;
        map.set(recObj[keyProp], recObj);
      }
      await writeFallbackListToMeta(db, storeName, Array.from(map.values()));
      return;
    }

    for (let offset = 0; offset < records.length; offset += IDB_BATCH_CHUNK_SIZE) {
      const chunk = records.slice(offset, offset + IDB_BATCH_CHUNK_SIZE);
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        for (const rec of chunk) {
          store.put(rec);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error(`Erro ao gravar lote em ${storeName}.`));
        tx.onabort = () => reject(tx.error || new Error(`Lote abortado em ${storeName}.`));
      });
    }
  });
}

async function deleteBatchFromStore(storeName: string, ids: string[]): Promise<void> {
  if (!ids || ids.length === 0) return;
  return withDbRetry(async (db) => {
    if (!db.objectStoreNames.contains(storeName)) {
      const keyProp = storeName === 'meta' ? 'key' : 'id';
      const idSet = new Set(ids);
      const existing = await readFallbackListFromMeta<Record<string, unknown>>(db, storeName);
      await writeFallbackListToMeta(
        db,
        storeName,
        existing.filter((item) => !idSet.has(String(item[keyProp] || '')))
      );
      return;
    }

    for (let offset = 0; offset < ids.length; offset += IDB_BATCH_CHUNK_SIZE) {
      const chunk = ids.slice(offset, offset + IDB_BATCH_CHUNK_SIZE);
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        for (const id of chunk) {
          store.delete(id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error(`Erro ao remover lote em ${storeName}.`));
        tx.onabort = () => reject(tx.error || new Error(`Remoção em lote abortada em ${storeName}.`));
      });
    }
  });
}

// ===== Helpers Fail-Safe para store local `product_photos` (nunca grava Blob em meta; nunca lança para UI) =====

async function getProductPhotoSafe(
  companyId: string,
  productId: string
): Promise<LocalProductPhotoRecord | null> {
  const cid = String(companyId || '').trim();
  const pid = String(productId || '').trim();
  if (!cid || !pid) return null;
  try {
    return await withDbRetry(async (db) => {
      if (!db.objectStoreNames.contains('product_photos')) return null;
      return new Promise<LocalProductPhotoRecord | null>((resolve) => {
        try {
          const tx = db.transaction('product_photos', 'readonly');
          const req = tx.objectStore('product_photos').get(buildProductPhotoKey(cid, pid));
          req.onsuccess = () => {
            const rec = req.result as LocalProductPhotoRecord | undefined;
            resolve(rec && rec.blob ? rec : null);
          };
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    });
  } catch {
    return null;
  }
}

async function getProductPhotosForIdsSafe(
  companyId: string,
  productIds: string[]
): Promise<Map<string, LocalProductPhotoRecord>> {
  const result = new Map<string, LocalProductPhotoRecord>();
  const cid = String(companyId || '').trim();
  if (!cid || !productIds || productIds.length === 0) return result;
  const uniqueIds = Array.from(
    new Set(productIds.map((id) => String(id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return result;

  try {
    await withDbRetry(async (db) => {
      if (!db.objectStoreNames.contains('product_photos')) return;
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction('product_photos', 'readonly');
          const store = tx.objectStore('product_photos');
          let remaining = uniqueIds.length;
          for (const pid of uniqueIds) {
            const req = store.get(buildProductPhotoKey(cid, pid));
            req.onsuccess = () => {
              const rec = req.result as LocalProductPhotoRecord | undefined;
              if (rec && rec.blob) {
                result.set(pid, rec);
              }
              remaining -= 1;
              if (remaining <= 0) resolve();
            };
            req.onerror = () => {
              remaining -= 1;
              if (remaining <= 0) resolve();
            };
          }
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
    });
  } catch {
    // Falha silenciosa garantida (IndexedDB bloqueado/indisponível nunca interrompe catálogo)
  }
  return result;
}

async function saveProductPhotoSafe(
  companyId: string,
  productId: string,
  blob: Blob,
  mimeType: ProductPhotoMimeType,
  options?: { sizePx?: number; fitMode?: 'contain' | 'crop' }
): Promise<boolean> {
  const cid = String(companyId || '').trim();
  const pid = String(productId || '').trim();
  if (!cid || !pid || !blob) return false;
  try {
    return await withDbRetry(async (db) => {
      if (!db.objectStoreNames.contains('product_photos')) return false;
      const record: LocalProductPhotoRecord = {
        id: buildProductPhotoKey(cid, pid),
        companyId: cid,
        productId: pid,
        blob,
        mimeType,
        ...(typeof options?.sizePx === 'number' ? { sizePx: options.sizePx } : {}),
        ...(options?.fitMode ? { fitMode: options.fitMode } : {}),
        updatedAtIso: new Date().toISOString(),
      };
      return new Promise<boolean>((resolve) => {
        try {
          const tx = db.transaction('product_photos', 'readwrite');
          tx.objectStore('product_photos').put(record);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
          tx.onabort = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
    });
  } catch {
    return false;
  }
}

async function deleteProductPhotoSafe(companyId: string, productId: string): Promise<boolean> {
  const cid = String(companyId || '').trim();
  const pid = String(productId || '').trim();
  if (!cid || !pid) return false;
  try {
    return await withDbRetry(async (db) => {
      if (!db.objectStoreNames.contains('product_photos')) return false;
      return new Promise<boolean>((resolve) => {
        try {
          const tx = db.transaction('product_photos', 'readwrite');
          tx.objectStore('product_photos').delete(buildProductPhotoKey(cid, pid));
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
          tx.onabort = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
    });
  } catch {
    return false;
  }
}

async function deleteProductPhotosByIndexSafe(
  indexName: 'by_company' | 'by_product',
  keys: string[]
): Promise<void> {
  const cleanKeys = Array.from(new Set(keys.map((k) => String(k || '').trim()).filter(Boolean)));
  if (cleanKeys.length === 0) return;
  try {
    await withDbRetry(async (db) => {
      if (!db.objectStoreNames.contains('product_photos')) return;
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction('product_photos', 'readwrite');
          const store = tx.objectStore('product_photos');
          if (!store.indexNames.contains(indexName)) {
            resolve();
            return;
          }
          const idx = store.index(indexName);
          for (const key of cleanKeys) {
            const keyReq = idx.getAllKeys(IDBKeyRange.only(key));
            keyReq.onsuccess = () => {
              const primaryKeys = (keyReq.result || []) as IDBValidKey[];
              for (const pk of primaryKeys) {
                store.delete(pk);
              }
            };
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
          tx.onabort = () => resolve();
        } catch {
          resolve();
        }
      });
    });
  } catch {
    // Falha silenciosa garantida
  }
}

function inferProductCategory(p: Product): string {
  if (p.category && p.category.trim()) return p.category.trim();
  const seedMatch = INITIAL_PRODUCTS.find((sp) => sp.id === p.id || sp.code === p.code);
  if (seedMatch?.category) return seedMatch.category;
  const lower = p.name.toLowerCase();
  if (/água|agua|sumo|refrigerante|bebida|cerveja|vinho/.test(lower)) return 'Bebidas';
  if (/pão|pao|bolo|pastel|padaria/.test(lower)) return 'Padaria';
  if (/café|cafe|chá|cha/.test(lower)) return 'Cafetaria';
  if (/serviço|servico|entrega|transporte|taxa/.test(lower)) return 'Serviços';
  return 'Mercearia';
}

export async function findCompanyByNif(rawNif: string): Promise<CompanyRecord | null> {
  const normalized = normalizeCompanyNif(rawNif);
  if (!normalized) return null;

  return withDbRetry(async (db) => {
    if (!db.objectStoreNames.contains('companies')) {
      const list = await readFallbackListFromMeta<CompanyRecord>(db, 'companies');
      return (
        list.find((c) => normalizeCompanyNif(c.normalizedNif || c.profile.nif) === normalized) ||
        null
      );
    }
    return new Promise<CompanyRecord | null>((resolve, reject) => {
      const tx = db.transaction('companies', 'readonly');
      const store = tx.objectStore('companies');
      if (store.indexNames.contains('by_normalized_nif')) {
        const idx = store.index('by_normalized_nif');
        const req = idx.get(normalized);
        req.onsuccess = () => resolve((req.result as CompanyRecord | undefined) || null);
        req.onerror = () => reject(req.error);
        return;
      }
      const allReq = store.getAll();
      allReq.onsuccess = () => {
        const found =
          ((allReq.result as CompanyRecord[]) || []).find(
            (c) => normalizeCompanyNif(c.normalizedNif || c.profile.nif) === normalized
          ) || null;
        resolve(found);
      };
      allReq.onerror = () => reject(allReq.error);
    });
  });
}

async function healOrphanCompanyRecordsOnce(): Promise<void> {
  if (orphanRecordsChecked) return;
  orphanRecordsChecked = true;

  const [rawProducts, rawCustomers, rawInvoices] = await Promise.all([
    getAllFromStore<Product>('products'),
    getAllFromStore<Customer>('customers'),
    getAllFromStore<InvoiceRecord>('invoices'),
  ]);

  for (const p of rawProducts) {
    if (!p.companyId) {
      await putInStore('products', {
        ...p,
        companyId: JAIMONA_COMPANY_ID,
        category: inferProductCategory(p),
      });
    }
  }
  for (const c of rawCustomers) {
    if (!c.companyId) {
      await putInStore('customers', {
        ...c,
        companyId: JAIMONA_COMPANY_ID,
      });
    }
  }
  for (const inv of rawInvoices) {
    if (!inv.companyId) {
      await putInStore('invoices', {
        ...inv,
        companyId: JAIMONA_COMPANY_ID,
      });
    }
  }
}

export function canViewerAccessTenant(
  company: CompanyRecord,
  allMembers: CompanyMember[],
  viewer?: WorkspaceViewerIdentity | null,
  hasLegacyV1Upgrade = false
): boolean {
  if (isDevSandboxCompany(company)) {
    return isDevSandboxRuntime();
  }
  const emailLower = String(viewer?.email || '').trim().toLowerCase();
  const uid = String(viewer?.uid || '').trim();
  const supportCompanyId = String(viewer?.supportCompanyId || '').trim();
  const compOwnerUid = String(company.ownerUid || '').trim();
  const compOwnerEmail = String(company.ownerEmail || '')
    .trim()
    .toLowerCase();

  // Sem autenticação Cloud ativa (aba anónima, navegador novo limpo ou após Logout):
  // Apenas empresas criadas localmente neste próprio terminal sem titular Cloud atribuído são abertas.
  // Empresas vinculadas a uma conta Cloud (incluindo comp_jaimona) exigem sessão autenticada.
  if (!uid && !emailLower) {
    if (company.id === JAIMONA_COMPANY_ID) {
      return hasLegacyV1Upgrade;
    }
    return !compOwnerUid && !compOwnerEmail;
  }

  // Super-Admin da plataforma (wtmedia0@gmail.com) só entra em empresas de terceiros quando
  // aciona explicitamente o modo de Suporte Técnico Auditado no Painel Master.
  if (isPlatformAdminEmail(emailLower) && supportCompanyId && company.id === supportCompanyId) {
    return true;
  }

  // Proprietário verificado por UID ou Email do titular
  if (uid && compOwnerUid && compOwnerUid === uid) {
    return true;
  }
  if (emailLower && compOwnerEmail && compOwnerEmail === emailLower) {
    return true;
  }
  if (company.id === JAIMONA_COMPANY_ID && isJaimonaOwnerEmail(emailLower)) {
    return true;
  }

  // Membro explícito ativo (qualquer função autorizada)
  const hasMembership = allMembers.some(
    (m) =>
      m.companyId === company.id &&
      resolveMemberStatus(m) === 'active' &&
      ((uid && m.uid === uid) || (emailLower && m.email.trim().toLowerCase() === emailLower))
  );
  if (hasMembership) {
    return true;
  }

  // Empresa criada localmente neste terminal ainda antes do login (sem ownerUid nem ownerEmail),
  // exceto comp_jaimona cujo titular explícito é jaimonacomercioeservicos@gmail.com
  if (!compOwnerUid && !compOwnerEmail && company.id !== JAIMONA_COMPANY_ID) {
    return true;
  }

  return false;
}

export async function ensureJaimonaSeedTenantPresent(options?: {
  markSeedAsSynced?: boolean;
}): Promise<void> {
  const existingJaimona = await getFromStore<CompanyRecord>('companies', JAIMONA_COMPANY_ID);
  if (existingJaimona) {
    const needsOwnerFix = !isJaimonaOwnerEmail(existingJaimona.ownerEmail);
    const needsPlanUpgrade =
      !existingJaimona.plan || existingJaimona.plan.planTier === 'FREE';
    if (needsOwnerFix || needsPlanUpgrade) {
      await putInStore('companies', {
        ...existingJaimona,
        ownerUid: needsOwnerFix ? undefined : existingJaimona.ownerUid,
        ownerEmail: JAIMONA_OWNER_EMAIL,
        plan: needsPlanUpgrade
          ? {
              planTier: 'PROFISSIONAL',
              commercialActive: true,
              maxUsers: null,
              maxInvoicesPerMonth: null,
              updatedAtIso: new Date().toISOString(),
            }
          : existingJaimona.plan,
      });
    }
    return;
  }

  const syncedFlag = Boolean(options?.markSeedAsSynced);
  const syncStateFlag = syncedFlag ? 'synced' : 'pending';
  const jaimonaSettings: AppSettings = {
    ...createDefaultSettingsForCompany(JAIMONA_INITIAL_COMPANY),
    synced: syncedFlag,
    syncState: syncStateFlag,
  };
  await putInStore('companies', {
    ...JAIMONA_INITIAL_COMPANY,
    synced: syncedFlag,
    syncState: syncStateFlag,
  });
  for (const p of INITIAL_PRODUCTS) {
    await putInStore('products', {
      ...p,
      companyId: JAIMONA_COMPANY_ID,
      synced: syncedFlag,
      syncState: syncStateFlag,
    });
  }
  for (const c of INITIAL_CUSTOMERS) {
    await putInStore('customers', {
      ...c,
      companyId: JAIMONA_COMPANY_ID,
      synced: syncedFlag,
      syncState: syncStateFlag,
    });
  }
  await putInStore('invoices', {
    ...createSeedInvoice(),
    companyId: JAIMONA_COMPANY_ID,
    synced: syncedFlag,
    syncState: syncStateFlag,
  });
  await putInStore('meta', {
    key: `app_settings:${JAIMONA_COMPANY_ID}`,
    value: jaimonaSettings,
  });
}

async function wipeDevSandboxLocalData(): Promise<void> {
  await deleteFromStore('companies', DEV_SANDBOX_COMPANY_ID).catch(() => null);

  const companyScopedStores = [
    'products',
    'customers',
    'invoices',
    'cash_sessions',
    'cash_movements',
    'stock_movements',
    'suppliers',
    'purchases',
    'company_members',
    'company_roles',
    'security_audit_logs',
    'sync_queue',
  ] as const;

  for (const storeName of companyScopedStores) {
    const rows = await getAllByCompanyIndex<{ id: string; companyId?: string }>(
      storeName,
      DEV_SANDBOX_COMPANY_ID
    ).catch(() => []);
    if (rows.length > 0) {
      await deleteBatchFromStore(
        storeName,
        rows.map((r) => r.id)
      ).catch(() => null);
    }
  }

  await deleteProductPhotosByIndexSafe('by_company', [DEV_SANDBOX_COMPANY_ID]);

  const metaKeys = [
    `app_settings:${DEV_SANDBOX_COMPANY_ID}`,
    `pos_draft:${DEV_SANDBOX_COMPANY_ID}`,
    `suspended_sales:${DEV_SANDBOX_COMPANY_ID}`,
    `sync_conflicts:${DEV_SANDBOX_COMPANY_ID}`,
    `sync_baselines:${DEV_SANDBOX_COMPANY_ID}`,
    `committed_ops:${DEV_SANDBOX_COMPANY_ID}`,
    'dev_sandbox_pin_seed_version',
  ];
  for (const key of metaKeys) {
    await deleteFromStore('meta', key).catch(() => null);
  }
}

export async function ensureDevSandboxTenantPresent(options?: {
  forceReset?: boolean;
  runtimeOverride?: DevSandboxRuntimeOverride;
}): Promise<boolean> {
  if (!isDevSandboxRuntime(options?.runtimeOverride)) {
    return false;
  }

  const existing = await getFromStore<CompanyRecord>('companies', DEV_SANDBOX_COMPANY_ID);
  if (existing && !options?.forceReset) {
    const existingSeries = seriesStorage.loadSeries(DEV_SANDBOX_COMPANY_ID);
    if (existingSeries.length === 0) {
      const ds = buildDevSandboxDataset();
      seriesStorage.saveSeries(DEV_SANDBOX_COMPANY_ID, ds.series);
    }
    const seedMeta = await getFromStore<{ key: string; value: number }>(
      'meta',
      'dev_sandbox_pin_seed_version'
    );
    if (seedMeta?.value !== DEV_SANDBOX_PIN_SEED_VERSION) {
      const unifiedHash = await hashMemberPin(DEV_SANDBOX_UNIFIED_PIN).catch(() => undefined);
      if (unifiedHash) {
        const existingMembers = await getAllByCompanyIndex<CompanyMember>(
          'company_members',
          DEV_SANDBOX_COMPANY_ID
        );
        const nowIso = new Date().toISOString();
        if (existingMembers.length > 0) {
          await putBatchInStore(
            'company_members',
            existingMembers.map((m) => ({
              ...m,
              pinHash: unifiedHash,
              pinUpdatedAtIso: nowIso,
              pinFailedAttempts: 0,
              pinLockedUntilIso: undefined,
              updatedAtIso: nowIso,
            }))
          );
        }
        await putInStore('meta', {
          key: 'dev_sandbox_pin_seed_version',
          value: DEV_SANDBOX_PIN_SEED_VERSION,
        });
      }
    }
    return false;
  }

  if (options?.forceReset) {
    await wipeDevSandboxLocalData();
  }

  const dataset = buildDevSandboxDataset();
  const nowIso = dataset.company.createdAtIso;
  const unifiedHash = await hashMemberPin(DEV_SANDBOX_UNIFIED_PIN).catch(() => undefined);

  const membersWithPins: CompanyMember[] = dataset.members.map((m) => ({
    ...m,
    ...(unifiedHash ? { pinHash: unifiedHash, pinUpdatedAtIso: nowIso } : {}),
  }));

  await putInStore('companies', dataset.company);
  await putInStore('meta', {
    key: `app_settings:${DEV_SANDBOX_COMPANY_ID}`,
    value: dataset.settings,
  });
  await putBatchInStore('company_roles', buildDefaultCompanyRoles(DEV_SANDBOX_COMPANY_ID));
  await putBatchInStore('company_members', membersWithPins);
  await putBatchInStore('products', dataset.products);
  await putBatchInStore('customers', dataset.customers);
  await putBatchInStore('suppliers', dataset.suppliers);
  await putBatchInStore('purchases', dataset.purchases);
  await putBatchInStore('invoices', dataset.invoices);
  await putBatchInStore('cash_sessions', dataset.cashSessions);
  await putBatchInStore('cash_movements', dataset.cashMovements);
  await putBatchInStore('stock_movements', dataset.stockMovements);
  seriesStorage.saveSeries(DEV_SANDBOX_COMPANY_ID, dataset.series);
  await putInStore('meta', {
    key: 'dev_sandbox_pin_seed_version',
    value: DEV_SANDBOX_PIN_SEED_VERSION,
  });

  return true;
}

export async function resetDevSandboxTenant(options?: {
  runtimeOverride?: DevSandboxRuntimeOverride;
}): Promise<boolean> {
  return ensureDevSandboxTenantPresent({
    forceReset: true,
    runtimeOverride: options?.runtimeOverride,
  });
}

async function ensureMulticompanyInitialized(viewer?: WorkspaceViewerIdentity | null): Promise<void> {
  const seededMeta = await getFromStore<{ key: string; value: boolean }>('meta', 'seeded');

  if (!seededMeta?.value) {
    // Verifica se já existem dados reais gravados antes de inicializar (proteção extra contra perda de dados)
    const [existingComps, existingProds, existingCusts, existingInvs] = await Promise.all([
      getAllFromStore<CompanyRecord>('companies'),
      getAllFromStore<Product>('products'),
      getAllFromStore<Customer>('customers'),
      getAllFromStore<InvoiceRecord>('invoices'),
    ]);
    const hasExistingRealData =
      existingComps.length > 0 ||
      existingProds.length > 0 ||
      existingCusts.length > 0 ||
      existingInvs.length > 0;

    if (!hasExistingRealData) {
      // Em abas anónimas, visitantes não autenticados ou contas de terceiros, NUNCA injetamos comp_jaimona.
      // Apenas se a sessão já autenticada for explicitamente jaimonacomercioeservicos@gmail.com é preparado o tenant JAIMONA.
      const isExplicitJaimonaOwner = Boolean(viewer && isJaimonaOwnerEmail(viewer.email));
      if (isExplicitJaimonaOwner) {
        await ensureJaimonaSeedTenantPresent({ markSeedAsSynced: true });
        await putInStore('meta', { key: 'active_company_id', value: JAIMONA_COMPANY_ID });
      } else if (isDevSandboxRuntime()) {
        await ensureDevSandboxTenantPresent();
        await putInStore('meta', { key: 'active_company_id', value: DEV_SANDBOX_COMPANY_ID });
      } else {
        await putInStore('meta', { key: 'active_company_id', value: '' });
      }

      await putInStore('meta', {
        key: 'migration_multicompany_v2',
        value: {
          completedAtIso: new Date().toISOString(),
          mode: 'clean_saas_onboarding',
        },
      });
      await putInStore('meta', { key: 'seeded', value: true });
      orphanRecordsChecked = true;
      return;
    }

    // Se já havia registos mas faltava a flag 'seeded', marca seeded=true sem sobrescrever nada!
    await putInStore('meta', { key: 'seeded', value: true });
  }

  // Migração idempotente e repetível de instalações existentes (v1 -> v2+)
  const migrationDone = await getFromStore<{
    key: string;
    value: { completedAtIso: string; mode: string };
  }>('meta', 'migration_multicompany_v2');

  const existingJaimona = await getFromStore<CompanyRecord>('companies', JAIMONA_COMPANY_ID);
  if (
    existingJaimona &&
    (!isJaimonaOwnerEmail(existingJaimona.ownerEmail) ||
      existingJaimona.plan?.planTier === 'FREE')
  ) {
    const needsOwnerFix = !isJaimonaOwnerEmail(existingJaimona.ownerEmail);
    await putInStore('companies', {
      ...existingJaimona,
      ownerUid: needsOwnerFix ? undefined : existingJaimona.ownerUid,
      ownerEmail: JAIMONA_OWNER_EMAIL,
      plan:
        existingJaimona.plan?.planTier === 'FREE'
          ? {
              planTier: 'PROFISSIONAL',
              commercialActive: true,
              maxUsers: null,
              maxInvoicesPerMonth: null,
              updatedAtIso: new Date().toISOString(),
            }
          : existingJaimona.plan,
    });
  }

  if (migrationDone?.value) {
    await healOrphanCompanyRecordsOnce();
    return;
  }

  const [rawProducts, rawCustomers, rawInvoices, legacySettingsMeta, legacyDraftMeta, existingBackup] =
    await Promise.all([
      getAllFromStore<Product>('products'),
      getAllFromStore<Customer>('customers'),
      getAllFromStore<InvoiceRecord>('invoices'),
      getFromStore<{ key: string; value: AppSettings }>('meta', 'app_settings'),
      getFromStore<{ key: string; value: PosWorkspaceDraft }>('meta', 'pos_draft'),
      getFromStore<{ key: string; value: PreMulticompanySnapshot }>(
        'meta',
        'backup_pre_multicompany_v1'
      ),
    ]);

  // 1. Grava cópia de segurança imutável ANTES de qualquer alteração nos registos v1
  if (!existingBackup?.value) {
    const snapshot: PreMulticompanySnapshot = {
      capturedAtIso: new Date().toISOString(),
      products: rawProducts,
      customers: rawCustomers,
      invoices: rawInvoices,
      settings: legacySettingsMeta?.value || null,
      posDraft: legacyDraftMeta?.value || null,
    };
    await putInStore('meta', { key: 'backup_pre_multicompany_v1', value: snapshot });
  }

  // 2. Regista a JAIMONA como tenant regular preservando personalizações existentes e fixando ownerEmail
  const legacySettings = legacySettingsMeta?.value;
  const hasValidLegacyNif =
    legacySettings?.company?.nif && legacySettings.company.nif !== '---';
  const jaimonaProfile: CompanyProfile = {
    ...JAIMONA_COMPANY,
    ...(hasValidLegacyNif ? legacySettings!.company : {}),
    nif: hasValidLegacyNif ? legacySettings!.company.nif : JAIMONA_COMPANY.nif,
  };

  const jaimonaRecord: CompanyRecord = existingJaimona
    ? {
        ...existingJaimona,
        ownerEmail: existingJaimona.ownerEmail || JAIMONA_OWNER_EMAIL,
      }
    : {
        ...JAIMONA_INITIAL_COMPANY,
        normalizedNif: normalizeCompanyNif(jaimonaProfile.nif),
        profile: jaimonaProfile,
        ownerEmail: JAIMONA_OWNER_EMAIL,
        synced: Boolean(legacySettings?.synced),
        syncState: legacySettings?.synced ? 'synced' : 'pending',
        updatedAtIso: new Date().toISOString(),
      };
  await putInStore('companies', jaimonaRecord);

  // 3. Associa registos v1 existentes a comp_jaimona preservando 100% dos IDs originais
  for (const p of rawProducts) {
    const category = inferProductCategory(p);
    if (!p.companyId || !p.category) {
      await putInStore('products', {
        ...p,
        companyId: p.companyId || JAIMONA_COMPANY_ID,
        category,
        syncState: p.syncState || (p.synced ? 'synced' : 'pending'),
      });
    }
  }

  for (const c of rawCustomers) {
    if (!c.companyId) {
      await putInStore('customers', {
        ...c,
        companyId: JAIMONA_COMPANY_ID,
        syncState: c.syncState || (c.synced ? 'synced' : 'pending'),
      });
    }
  }

  for (const inv of rawInvoices) {
    if (!inv.companyId) {
      await putInStore('invoices', {
        ...inv,
        companyId: JAIMONA_COMPANY_ID,
        syncState: inv.syncState || (inv.synced ? 'synced' : 'pending'),
      });
    }
  }

  // 4. Espelha configurações e rascunho POS para as chaves particionadas por empresa
  const baseJaimonaSettings = createDefaultSettingsForCompany(jaimonaRecord);
  const scopedSettings: AppSettings = {
    ...(legacySettings || baseJaimonaSettings),
    companyId: JAIMONA_COMPANY_ID,
    company: jaimonaProfile,
    syncState: legacySettings?.syncState || (legacySettings?.synced ? 'synced' : 'pending'),
  };
  await putInStore('meta', { key: `app_settings:${JAIMONA_COMPANY_ID}`, value: scopedSettings });

  if (legacyDraftMeta?.value) {
    await putInStore('meta', {
      key: `pos_draft:${JAIMONA_COMPANY_ID}`,
      value: { ...legacyDraftMeta.value, companyId: JAIMONA_COMPANY_ID },
    });
  }

  const activeCompanyMeta = await getFromStore<{ key: string; value: string }>(
    'meta',
    'active_company_id'
  );
  if (!activeCompanyMeta?.value) {
    await putInStore('meta', { key: 'active_company_id', value: JAIMONA_COMPANY_ID });
  }

  await putInStore('meta', {
    key: 'migration_multicompany_v2',
    value: { completedAtIso: new Date().toISOString(), mode: 'upgraded_from_v1' },
  });
}

async function persistTerminalAnonTrialRecord(
  record: AnonymousTerminalTrialRecord
): Promise<AnonymousTerminalTrialRecord> {
  await putInStore('meta', { key: ANON_TRIAL_META_KEY, value: record });
  writeTerminalTrialToLocalStorage(record);
  return record;
}

async function loadMergedTerminalAnonTrial(
  nowIso = new Date().toISOString()
): Promise<AnonymousTerminalTrialRecord | null> {
  const idbMeta = await getFromStore<{ key: string; value: AnonymousTerminalTrialRecord }>(
    'meta',
    ANON_TRIAL_META_KEY
  ).catch(() => undefined);
  const lsRecord = readTerminalTrialFromLocalStorage();
  const merged = mergeTerminalTrialRecords(idbMeta?.value, lsRecord, nowIso);
  if (!merged) return null;

  const needsIdbSync =
    !idbMeta?.value ||
    idbMeta.value.maxObservedIso !== merged.maxObservedIso ||
    idbMeta.value.anonDocumentsCount !== merged.anonDocumentsCount ||
    idbMeta.value.anonTrialStartedAtIso !== merged.anonTrialStartedAtIso ||
    idbMeta.value.registeredAtIso !== merged.registeredAtIso;
  const needsLsSync =
    !lsRecord ||
    lsRecord.maxObservedIso !== merged.maxObservedIso ||
    lsRecord.anonDocumentsCount !== merged.anonDocumentsCount ||
    lsRecord.anonTrialStartedAtIso !== merged.anonTrialStartedAtIso ||
    lsRecord.registeredAtIso !== merged.registeredAtIso;

  if (needsIdbSync) {
    await putInStore('meta', { key: ANON_TRIAL_META_KEY, value: merged }).catch(() => null);
  }
  if (needsLsSync) {
    writeTerminalTrialToLocalStorage(merged);
  }
  return merged;
}

async function ensureTerminalAnonTrialForCompany(
  company: CompanyRecord,
  fallbackInvoiceCount: number,
  nowIso = new Date().toISOString()
): Promise<AnonymousTerminalTrialRecord | null> {
  if (!company?.id || company.id === UNASSIGNED_TENANT_RECORD.id || isDevSandboxCompany(company)) {
    return loadMergedTerminalAnonTrial(nowIso);
  }

  const existing = await loadMergedTerminalAnonTrial(nowIso);
  const safeCompanyCount = Math.max(0, Math.floor(fallbackInvoiceCount));
  const companyMaxObserved = maxIsoTimestamp(
    nowIso,
    company.maxObservedIso,
    company.createdAtIso
  );

  if (!existing) {
    const initial: AnonymousTerminalTrialRecord = {
      anonTrialStartedAtIso: minIsoTimestamp(company.createdAtIso, nowIso) || nowIso,
      anonDocumentsCount: safeCompanyCount,
      anonTrialCompanyId: company.id,
      maxObservedIso: companyMaxObserved,
      ...(company.cloudRegistrationConfirmedAtIso && company.ownerUid
        ? {
            registeredUid: company.ownerUid,
            ...(company.ownerEmail ? { registeredEmail: company.ownerEmail } : {}),
            registeredCompanyId: company.id,
            registeredAtIso: company.cloudRegistrationConfirmedAtIso,
          }
        : {}),
      updatedAtIso: nowIso,
    };
    return persistTerminalAnonTrialRecord(initial);
  }

  const nextCount =
    existing.anonTrialCompanyId === company.id
      ? Math.max(existing.anonDocumentsCount, safeCompanyCount)
      : existing.anonDocumentsCount;
  const nextMaxObserved = maxIsoTimestamp(existing.maxObservedIso, companyMaxObserved);
  const nextCompanyId = existing.anonTrialCompanyId || company.id;

  if (
    nextCount !== existing.anonDocumentsCount ||
    nextMaxObserved !== existing.maxObservedIso ||
    nextCompanyId !== existing.anonTrialCompanyId
  ) {
    return persistTerminalAnonTrialRecord({
      ...existing,
      anonTrialCompanyId: nextCompanyId,
      anonDocumentsCount: nextCount,
      maxObservedIso: nextMaxObserved,
      updatedAtIso: nowIso,
    });
  }
  return existing;
}

export async function loadCompanyWorkspace(
  companyId: string,
  viewer?: WorkspaceViewerIdentity | null
): Promise<CompanyWorkspaceBundle> {
  await ensureMulticompanyInitialized(viewer);

  // Apenas o titular explícito da JAIMONA (jaimonacomercioeservicos@gmail.com) — ou o Super-Admin
  // quando aciona deliberadamente o modo de Suporte Técnico para comp_jaimona — prepara o tenant JAIMONA
  const isJaimonaOwner = Boolean(viewer && isJaimonaOwnerEmail(viewer.email));
  const isAdminInspectingJaimona = Boolean(
    viewer &&
      isPlatformAdminEmail(viewer.email) &&
      viewer.supportCompanyId === JAIMONA_COMPANY_ID
  );
  if (isJaimonaOwner || isAdminInspectingJaimona) {
    await ensureJaimonaSeedTenantPresent({ markSeedAsSynced: true });
  } else if (isDevSandboxRuntime()) {
    await ensureDevSandboxTenantPresent();
  }

  const [allCompaniesRaw, allMembersRaw, backupMeta, migrationMeta] = await Promise.all([
    getAllFromStore<CompanyRecord>('companies'),
    getAllFromStore<CompanyMember>('company_members'),
    getFromStore<{ key: string; value: PreMulticompanySnapshot }>(
      'meta',
      'backup_pre_multicompany_v1'
    ),
    getFromStore<{ key: string; value: { completedAtIso: string; mode: string } }>(
      'meta',
      'migration_multicompany_v2'
    ),
  ]);

  const hasLegacyV1Upgrade = migrationMeta?.value?.mode === 'upgraded_from_v1';

  // Filtra estritamente os tenants acessíveis ao utilizador autenticado (ou empresas locais sem titular Cloud)
  const accessibleCompanies = allCompaniesRaw.filter((comp) =>
    canViewerAccessTenant(comp, allMembersRaw, viewer, hasLegacyV1Upgrade)
  );

  // Ordenação 100% neutra entre todos os tenants (sem privilégio fixo para JAIMONA)
  accessibleCompanies.sort((a, b) =>
    a.profile.shortName.localeCompare(b.profile.shortName, 'pt')
  );

  // Se não houver nenhum tenant acessível (ex: novo utilizador autenticado ainda sem empresa registada),
  // devolve workspace neutro de onboarding sem carregar nem expor dados da JAIMONA!
  if (accessibleCompanies.length === 0) {
    await putInStore('meta', { key: 'active_company_id', value: '' });
    const terminalAnonTrial = await loadMergedTerminalAnonTrial();
    return {
      activeCompany: UNASSIGNED_TENANT_RECORD,
      companies: [],
      members: [],
      roles: [],
      securityAuditLogs: [],
      products: [],
      customers: [],
      invoices: [],
      cashSessions: [],
      cashMovements: [],
      stockMovements: [],
      suppliers: [],
      purchases: [],
      settings: { ...DEFAULT_SETTINGS },
      posDraft: null,
      hasPreMigrationBackup: Boolean(backupMeta?.value),
      requiresCompanyOnboarding: true,
      terminalAnonTrial,
    };
  }

  const activeCompany =
    (companyId ? accessibleCompanies.find((c) => c.id === companyId) : undefined) ||
    accessibleCompanies[0]!;

  // Coloca a empresa ativa no topo do seletor mantendo ordem alfabética nas restantes
  const sortedForSwitcher = [
    activeCompany,
    ...accessibleCompanies.filter((c) => c.id !== activeCompany.id),
  ];

  await putInStore('meta', { key: 'active_company_id', value: activeCompany.id });

  const [
    rawProducts,
    customers,
    invoices,
    cashSessions,
    cashMovements,
    stockMovements,
    suppliers,
    purchases,
    rawMembers,
    storedRoles,
    rawAuditLogs,
    scopedSettingsMeta,
    legacySettingsMeta,
    draftMeta,
  ] = await Promise.all([
    getAllByCompanyIndex<Product>('products', activeCompany.id),
    getAllByCompanyIndex<Customer>('customers', activeCompany.id),
    getAllByCompanyIndex<InvoiceRecord>('invoices', activeCompany.id),
    getAllByCompanyIndex<CashSession>('cash_sessions', activeCompany.id),
    getAllByCompanyIndex<CashMovement>('cash_movements', activeCompany.id),
    getAllByCompanyIndex<StockMovement>('stock_movements', activeCompany.id),
    getAllByCompanyIndex<Supplier>('suppliers', activeCompany.id),
    getAllByCompanyIndex<PurchaseRecord>('purchases', activeCompany.id),
    getAllByCompanyIndex<CompanyMember>('company_members', activeCompany.id),
    getAllByCompanyIndex<CompanyRoleDefinition>('company_roles', activeCompany.id),
    getAllByCompanyIndex<SecurityAuditEntry>('security_audit_logs', activeCompany.id),
    getFromStore<{ key: string; value: AppSettings }>(
      'meta',
      `app_settings:${activeCompany.id}`
    ),
    activeCompany.id === JAIMONA_COMPANY_ID
      ? getFromStore<{ key: string; value: AppSettings }>('meta', 'app_settings')
      : Promise.resolve(undefined),
    getFromStore<{ key: string; value: PosWorkspaceDraft }>(
      'meta',
      `pos_draft:${activeCompany.id}`
    ),
  ]);

  // Garante as 7 funções base do RBAC + preserva funções personalizadas da empresa
  const systemRoles = buildDefaultCompanyRoles(activeCompany.id);
  const rolesMap = new Map<string, CompanyRoleDefinition>();
  for (const sr of systemRoles) {
    rolesMap.set(sr.id, sr);
  }
  for (const r of storedRoles) {
    if (r && r.id) {
      rolesMap.set(r.id, r);
    }
  }
  const roles = Array.from(rolesMap.values());
  for (const sr of systemRoles) {
    if (!storedRoles.some((r) => r.id === sr.id)) {
      await putInStore('company_roles', sr);
    }
  }

  // Migração compatível de membros legados e bootstrap seguro do Proprietário local quando ausente
  const members: CompanyMember[] = [];
  for (const m of rawMembers) {
    const normalizedMember = normalizeLegacyMember(m, activeCompany.allowManagerCancel);
    members.push(normalizedMember);
    if (
      normalizedMember.roleId !== m.roleId ||
      normalizedMember.status !== m.status ||
      !Array.isArray(m.establishmentIds)
    ) {
      await putInStore('company_members', normalizedMember);
    }
  }
  if (!members.some((m) => m.role === 'owner')) {
    const nowIso = new Date().toISOString();
    const ownerUid =
      activeCompany.ownerUid ||
      viewer?.uid ||
      `owner_local_${activeCompany.id}`;
    const ownerEmail =
      activeCompany.ownerEmail ||
      (activeCompany.id === JAIMONA_COMPANY_ID ? JAIMONA_OWNER_EMAIL : viewer?.email || '') ||
      'proprietario@empresa.ao';
    const ownerBootstrap = normalizeLegacyMember(
      {
        id: `${activeCompany.id}_${ownerUid}`,
        companyId: activeCompany.id,
        uid: ownerUid,
        email: ownerEmail,
        emailLower: ownerEmail.trim().toLowerCase(),
        displayName:
          viewer?.uid && viewer.uid === ownerUid && viewer.email
            ? viewer.email.split('@')[0] || 'Proprietário'
            : 'Proprietário',
        role: 'owner',
        roleId: 'role_owner',
        status: 'active',
        allowInvoiceCancel: true,
        active: true,
        createdAtIso: activeCompany.createdAtIso || nowIso,
        updatedAtIso: nowIso,
      },
      activeCompany.allowManagerCancel
    );
    await putInStore('company_members', ownerBootstrap);
    members.unshift(ownerBootstrap);
  }

  const securityAuditLogs = [...rawAuditLogs].sort((a, b) =>
    b.createdAtIso.localeCompare(a.createdAtIso)
  );

  // Garante cliente Consumidor Final próprio da empresa e mantém localidade alinhada com o estabelecimento activo
  const directCustId = getDirectCustomerIdForCompany(activeCompany.id);
  const activeEst =
    activeCompany.profile.establishments?.find(
      (e) => e.id === activeCompany.profile.defaultEstablishmentId && e.active
    ) ||
    activeCompany.profile.establishments?.find((e) => e.isHeadquarters && e.active) ||
    activeCompany.profile.establishments?.find((e) => e.active);
  const expectedDirectLocality = resolveEstablishmentLocality(activeCompany.profile, activeEst);
  const existingDirect = customers.find((c) => c.id === directCustId);
  if (!existingDirect) {
    const directCustomer = createDirectCustomerForCompany(activeCompany);
    await putInStore('customers', directCustomer);
    customers.unshift(directCustomer);
  } else if (
    expectedDirectLocality &&
    expectedDirectLocality !== 'Angola' &&
    existingDirect.locality === 'Luanda - Angola' &&
    expectedDirectLocality !== 'Luanda - Angola'
  ) {
    const refreshedDirect: Customer = {
      ...existingDirect,
      customerType: 'CONSUMIDOR_FINAL',
      countryCode: activeCompany.profile.country || 'AO',
      ...(activeEst?.province || activeCompany.profile.province
        ? { province: activeEst?.province || activeCompany.profile.province }
        : {}),
      ...(activeEst?.municipality || activeCompany.profile.municipality
        ? { municipality: activeEst?.municipality || activeCompany.profile.municipality }
        : {}),
      locality: expectedDirectLocality,
      address: `Venda a Balcão — ${expectedDirectLocality}`,
      updatedAtIso: new Date().toISOString(),
    };
    await putInStore('customers', refreshedDirect);
    const idx = customers.findIndex((c) => c.id === directCustId);
    if (idx >= 0) customers[idx] = refreshedDirect;
  }

  // Normaliza categorias caso algum artigo antigo não tenha
  const products: Product[] = [];
  for (const p of rawProducts) {
    if (p.category && p.category.trim()) {
      products.push(p);
    } else {
      const upgraded: Product = {
        ...p,
        companyId: activeCompany.id,
        category: inferProductCategory(p),
      };
      await putInStore('products', upgraded);
      products.push(upgraded);
    }
  }

  products.sort((a, b) => a.code.localeCompare(b.code));
  customers.sort((a, b) =>
    a.id === directCustId ? -1 : b.id === directCustId ? 1 : a.name.localeCompare(b.name, 'pt')
  );
  invoices.sort((a, b) => b.issuedAtIso.localeCompare(a.issuedAtIso));
  cashSessions.sort((a, b) => b.openedAtIso.localeCompare(a.openedAtIso));
  cashMovements.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  stockMovements.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  suppliers.sort((a, b) => a.name.localeCompare(b.name, 'pt'));
  purchases.sort((a, b) => b.issuedAtIso.localeCompare(a.issuedAtIso));

  const activeCompanyNormalized: CompanyRecord = {
    ...activeCompany,
    profile: normalizeCompanyMasterProfile(activeCompany.profile),
  };

  const fallbackSettings = createDefaultSettingsForCompany(activeCompanyNormalized);
  const validLegacySettings =
    legacySettingsMeta?.value && legacySettingsMeta.value.company?.nif !== '---'
      ? legacySettingsMeta.value
      : undefined;
  const baseSettings = scopedSettingsMeta?.value || validLegacySettings || fallbackSettings;
  const resolvedSettings: AppSettings = {
    ...baseSettings,
    companyId: activeCompanyNormalized.id,
    company: activeCompanyNormalized.profile,
    defaultEstablishmentId:
      baseSettings.defaultEstablishmentId || activeCompanyNormalized.profile.defaultEstablishmentId,
    agtEnvironment:
      baseSettings.agtEnvironment || activeCompanyNormalized.profile.agtEnvironment || 'SIMULACAO',
  };

  const terminalAnonTrial = await ensureTerminalAnonTrialForCompany(
    activeCompanyNormalized,
    invoices.length
  );

  return {
    activeCompany,
    companies: sortedForSwitcher,
    members,
    roles,
    securityAuditLogs,
    products,
    customers,
    invoices,
    cashSessions,
    cashMovements,
    stockMovements,
    suppliers,
    purchases,
    settings: resolvedSettings,
    posDraft: draftMeta?.value || null,
    hasPreMigrationBackup: Boolean(backupMeta?.value),
    requiresCompanyOnboarding: false,
    terminalAnonTrial,
  };
}

export interface AuthorizedCompanyPortfolioItem {
  company: CompanyRecord;
  viewerRole: CompanyRole;
  viewerRoleLabelPt: string;
  memberDisplayName: string;
  invoiceCount: number;
  lastInvoiceIso?: string;
}

/**
 * Devolve a carteira de empresas estritamente autorizadas para o utilizador / contabilista actual,
 * respeitando o isolamento multi-empresa (canViewerAccessTenant) sem expor dados de terceiros.
 */
export async function getAuthorizedCompaniesOverview(
  viewer?: WorkspaceViewerIdentity | null
): Promise<AuthorizedCompanyPortfolioItem[]> {
  await ensureMulticompanyInitialized(viewer);

  const [allCompaniesRaw, allMembersRaw, allInvoicesRaw, migrationMeta] = await Promise.all([
    getAllFromStore<CompanyRecord>('companies'),
    getAllFromStore<CompanyMember>('company_members'),
    getAllFromStore<InvoiceRecord>('invoices'),
    getFromStore<{ key: string; value: { completedAtIso: string; mode: string } }>(
      'meta',
      'migration_multicompany_v2'
    ),
  ]);

  const hasLegacyV1Upgrade = migrationMeta?.value?.mode === 'upgraded_from_v1';
  const uid = String(viewer?.uid || '').trim();
  const emailLower = String(viewer?.email || '').trim().toLowerCase();

  const invoiceStatsByCompany = new Map<string, { count: number; lastIso?: string }>();
  for (const inv of allInvoicesRaw) {
    const cid = inv.companyId || JAIMONA_COMPANY_ID;
    const prev = invoiceStatsByCompany.get(cid);
    if (!prev) {
      invoiceStatsByCompany.set(cid, { count: 1, lastIso: inv.issuedAtIso });
    } else {
      prev.count += 1;
      if (inv.issuedAtIso && (!prev.lastIso || inv.issuedAtIso > prev.lastIso)) {
        prev.lastIso = inv.issuedAtIso;
      }
    }
  }

  const accessible = allCompaniesRaw.filter((comp) =>
    canViewerAccessTenant(comp, allMembersRaw, viewer, hasLegacyV1Upgrade)
  );

  const items: AuthorizedCompanyPortfolioItem[] = accessible.map((comp) => {
    const compOwnerUid = String(comp.ownerUid || '').trim();
    const compOwnerEmail = String(comp.ownerEmail || '').trim().toLowerCase();
    const isOwnerByRecord =
      Boolean(uid && compOwnerUid && compOwnerUid === uid) ||
      Boolean(emailLower && compOwnerEmail && compOwnerEmail === emailLower) ||
      (comp.id === JAIMONA_COMPANY_ID && isJaimonaOwnerEmail(emailLower));

    const matchedMember = allMembersRaw.find(
      (m) =>
        m.companyId === comp.id &&
        resolveMemberStatus(m) === 'active' &&
        ((uid && m.uid === uid) ||
          (emailLower && m.email.trim().toLowerCase() === emailLower))
    );

    const viewerRole: CompanyRole = isOwnerByRecord
      ? 'owner'
      : matchedMember
        ? resolveMemberBaseRole(matchedMember)
        : !compOwnerUid && !compOwnerEmail
          ? 'owner'
          : 'accountant';

    const stats = invoiceStatsByCompany.get(comp.id);
    return {
      company: {
        ...comp,
        profile: normalizeCompanyMasterProfile(comp.profile),
      },
      viewerRole,
      viewerRoleLabelPt: formatRoleLabelPt(viewerRole),
      memberDisplayName: matchedMember?.displayName || comp.ownerEmail || 'Operador Local',
      invoiceCount: stats?.count || 0,
      ...(stats?.lastIso ? { lastInvoiceIso: stats.lastIso } : {}),
    };
  });

  items.sort((a, b) =>
    a.company.profile.shortName.localeCompare(b.company.profile.shortName, 'pt')
  );
  return items;
}

export async function bootstrapLocalStore(
  preferredCompanyId?: string,
  viewer?: WorkspaceViewerIdentity | null
): Promise<CompanyWorkspaceBundle> {
  await ensureMulticompanyInitialized(viewer);
  const savedActiveMeta = await getFromStore<{ key: string; value: string }>(
    'meta',
    'active_company_id'
  );
  const targetCompanyId = preferredCompanyId ?? savedActiveMeta?.value ?? '';
  return loadCompanyWorkspace(targetCompanyId, viewer);
}

/**
 * Regista uma nova empresa localmente respeitando rigorosamente a regra legal:
 * 1 NIF = 1 única empresa em todo o sistema SILA-Billing.
 */
export async function registerNewCompanyLocal(
  input: RegisterCompanyInput
): Promise<CompanyRecord> {
  const validTaxRegimes: ReadonlyArray<AngolaTaxRegime> = ['GERAL', 'SIMPLIFICADO', 'EXCLUSAO'];
  if (!input.taxRegime || !validTaxRegimes.includes(input.taxRegime)) {
    throw new Error(
      'Seleccione obrigatoriamente o Regime Fiscal de IVA (Geral, Simplificado ou Exclusão). O sistema não escolhe um regime automaticamente.'
    );
  }

  await ensureMulticompanyInitialized({
    uid: input.ownerUid,
    email: input.ownerEmail,
  });

  const [existingCompaniesList, existingTerminalTrial] = await Promise.all([
    getAllFromStore<CompanyRecord>('companies'),
    loadMergedTerminalAnonTrial(),
  ]);
  const hasVerifiedGoogle = Boolean(
    input.ownerUid && input.hasVerifiedGoogleAuth !== false
  );
  const nonSandboxCompaniesCount = existingCompaniesList.filter(
    (c) => !isDevSandboxCompany(c)
  ).length;
  const terminalAllowance = canStartAdditionalCompanyOnTerminal({
    existingCompaniesCount: nonSandboxCompaniesCount,
    trial: existingTerminalTrial,
    authUser: hasVerifiedGoogle
      ? {
          uid: input.ownerUid,
          email: input.ownerEmail || 'verified@google.local',
          emailVerified: true,
        }
      : null,
  });
  if (!terminalAllowance.allowed) {
    throw new Error(
      terminalAllowance.reason ||
        'Para criar uma segunda empresa neste terminal, inicie sessão com a sua conta Google.'
    );
  }
  if (input.agtEnvironment === 'PRODUCAO' && !hasVerifiedGoogle) {
    throw new Error(
      'Para activar o Modo Produção (AGT), inicie sessão e registe a empresa com uma conta Google.'
    );
  }

  const nifCheck = validateCompanyNif(input.nif);
  if (!nifCheck.valid) {
    throw new Error(nifCheck.error || 'NIF inválido.');
  }

  const duplicate = await findCompanyByNif(nifCheck.normalized);
  if (duplicate) {
    throw new Error(
      `O NIF ${input.nif.trim()} já pertence à empresa "${duplicate.profile.shortName}". Cada NIF pode cadastrar apenas uma única empresa.`
    );
  }

  if (input.termsAccepted === false) {
    throw new Error(
      `É obrigatório aceitar os Termos de Utilização institucionais (${VITRONIS_INSTITUTIONAL.shortName}) para registar a empresa.`
    );
  }

  const legalName = input.legalName.trim();
  const shortName = (input.shortName || legalName).trim().slice(0, 64);
  if (!legalName) {
    throw new Error('A designação social da empresa é obrigatória.');
  }

  const logoCheck = validateLogoDataUrl(input.logoUrl);
  if (!logoCheck.valid) {
    throw new Error(logoCheck.error || 'Logótipo da empresa inválido.');
  }
  const iban1Check = validateAngolaIban(input.iban1);
  if (!iban1Check.valid) {
    throw new Error(iban1Check.error || 'IBAN principal inválido.');
  }

  const now = new Date().toISOString();
  const slug = Math.random().toString(36).slice(2, 7);
  const companyId = `comp_${Date.now()}_${slug}`;
  const rawAddress = (input.address || '').trim();
  const rawProvince = (input.province || '').trim();
  const rawMunicipality = (input.municipality || '').trim();
  const inferredProvinceFromAddress = inferAngolanProvinceFromText(rawAddress);
  const rawCityCountry = (input.cityCountry || '').trim();
  const rawCityPrefix = rawCityCountry
    ? rawCityCountry.split('-')[0]!.split(',')[0]!.trim()
    : '';
  const resolvedProvince =
    rawProvince ||
    (inferredProvinceFromAddress &&
    (!rawCityPrefix || rawCityPrefix.toLowerCase() === 'luanda') &&
    inferredProvinceFromAddress.toLowerCase() !== 'luanda'
      ? inferredProvinceFromAddress
      : inferAngolanProvinceFromText(rawCityCountry)) ||
    rawCityPrefix ||
    undefined;
  const resolvedMunicipality = rawMunicipality || resolvedProvince || undefined;
  const resolvedCityCountry =
    resolvedProvince || resolvedMunicipality
      ? resolveEstablishmentLocality({
          municipality: resolvedMunicipality,
          province: resolvedProvince,
          cityCountry: rawCityCountry || 'Angola',
          country: 'AO',
        })
      : rawCityCountry || 'Angola';

  const normalizedProfile = normalizeCompanyMasterProfile({
    legalName: legalName.slice(0, 160),
    shortName,
    legalNature: input.legalNature,
    cae: input.cae?.trim().slice(0, 32),
    commercialRegistry: input.commercialRegistry?.trim().slice(0, 80),
    shareCapital: input.shareCapital?.trim().slice(0, 40),
    nif: input.nif.trim().slice(0, 32),
    taxRegime: input.taxRegime,
    taxOffice: input.taxOffice?.trim().slice(0, 120),
    taxEntity: input.taxEntity?.trim().slice(0, 120),
    specialTaxTerritory: input.specialTaxTerritory,
    agtEnvironment: input.agtEnvironment === 'PRODUCAO' ? 'PRODUCAO' : 'SIMULACAO',
    address: (rawAddress || resolvedCityCountry).slice(0, 160),
    municipality: resolvedMunicipality?.slice(0, 80),
    province: resolvedProvince?.slice(0, 80),
    cityCountry: resolvedCityCountry.slice(0, 80),
    postalCode: input.postalCode?.trim().slice(0, 32),
    country: 'AO',
    phone: (input.phone || '').trim().slice(0, 40),
    mobile: input.mobile?.trim().slice(0, 40),
    whatsapp: input.whatsapp?.trim().slice(0, 40),
    email: (input.email || input.ownerEmail || '').trim().slice(0, 120),
    billingEmail: input.billingEmail?.trim().slice(0, 120),
    website: input.website?.trim().slice(0, 160),
    tagline: (input.tagline || 'Obrigado pela preferência').trim().slice(0, 120),
    logoUrl: input.logoUrl?.trim() || undefined,
    showLogoOnPos: Boolean(input.logoUrl),
    showLogoOnA4: Boolean(input.logoUrl),
    bankName1: input.bankName1?.trim().slice(0, 80),
    iban1: iban1Check.normalized || undefined,
    legalRepresentativeName: input.legalRepresentativeName?.trim().slice(0, 120),
    accountantName: input.accountantName?.trim().slice(0, 120),
    establishments: input.establishments,
    warehouses: input.warehouses,
  });

  if (normalizedProfile.agtEnvironment === 'PRODUCAO') {
    const prodCheck = evaluateCompanyMasterCompleteness(normalizedProfile, {
      series: [],
      requireProductionSeriesCheck: true,
    });
    if (!prodCheck.readyForProductionEmission) {
      throw new Error(
        `A empresa deve iniciar em Simulação até completar a Ficha Mestre e activar série de Produção: ${prodCheck.blockingIssues.map((i) => i.message).join(' ')}`
      );
    }
  }

  const newCompany: CompanyRecord = {
    id: companyId,
    normalizedNif: nifCheck.normalized,
    profile: normalizedProfile,
    status: 'active',
    plan: {
      planTier: 'FREE',
      commercialActive: false,
      maxUsers: null,
      maxInvoicesPerMonth: null,
      updatedAtIso: now,
    },
    baseSequence: 0,
    allowManagerCancel: false,
    ownerUid: input.ownerUid,
    ownerEmail: input.ownerEmail,
    termsAcceptedVersion: VITRONIS_INSTITUTIONAL.termsVersion,
    termsAcceptedAtIso: now,
    maxObservedIso: now,
    syncState: 'pending',
    synced: false,
    createdAtIso: now,
    updatedAtIso: now,
  };

  await putInStore('companies', newCompany);

  const directCustomer = createDirectCustomerForCompany(newCompany);
  await putInStore('customers', directCustomer);

  const defaultSettings = createDefaultSettingsForCompany(newCompany);
  defaultSettings.defaultEstablishmentId = normalizedProfile.defaultEstablishmentId;
  defaultSettings.agtEnvironment = normalizedProfile.agtEnvironment;
  await putInStore('meta', { key: `app_settings:${companyId}`, value: defaultSettings });

  if (input.ownerUid) {
    const ownerMember: CompanyMember = {
      id: `${companyId}_${input.ownerUid}`,
      companyId,
      uid: input.ownerUid,
      email: input.ownerEmail || '',
      displayName: input.ownerDisplayName || input.ownerEmail || 'Proprietário',
      role: 'owner',
      allowInvoiceCancel: true,
      active: true,
      createdAtIso: now,
      updatedAtIso: now,
    };
    await putInStore('company_members', ownerMember);
  }

  if (input.copyStarterCatalog) {
    const starterProducts = createStarterProductsForCompany(companyId);
    for (const sp of starterProducts) {
      await putInStore('products', sp);
    }
  }

  if (!existingTerminalTrial || !existingTerminalTrial.anonTrialCompanyId) {
    await persistTerminalAnonTrialRecord({
      anonTrialStartedAtIso: now,
      anonDocumentsCount: 0,
      anonTrialCompanyId: companyId,
      maxObservedIso: now,
      updatedAtIso: now,
    });
  } else {
    await persistTerminalAnonTrialRecord({
      ...existingTerminalTrial,
      maxObservedIso: maxIsoTimestamp(existingTerminalTrial.maxObservedIso, now),
      updatedAtIso: now,
    });
  }

  return newCompany;
}

/**
 * Atualiza configurações e Ficha Mestre da empresa ativa:
 * - Garante unicidade de NIF (1 NIF = 1 Empresa)
 * - Valida segurança do logótipo (bloqueia SVG/XSS/excesso de tamanho) e formato IBAN AO06
 * - Permite gravação parcial em modo Simulação
 * - Exige completude total + série de Produção antes de activar modo Produção
 */
export async function saveCompanySettingsScoped(
  companyId: string,
  settings: AppSettings,
  options?: { isCloudSync?: boolean }
): Promise<CompanyRecord> {
  if (!companyId) {
    throw new Error('Selecione ou cadastre uma empresa antes de gravar as configurações.');
  }

  const nifCheck = validateCompanyNif(settings.company.nif);
  if (!nifCheck.valid) {
    throw new Error(nifCheck.error || 'NIF inválido.');
  }

  const duplicate = await findCompanyByNif(nifCheck.normalized);
  if (duplicate && duplicate.id !== companyId) {
    throw new Error(
      `O NIF ${settings.company.nif.trim()} já está registado noutra empresa ("${duplicate.profile.shortName}"). Não é permitido duplicar NIF no sistema.`
    );
  }

  const logoCheck = validateLogoDataUrl(settings.company.logoUrl);
  if (!logoCheck.valid) {
    throw new Error(logoCheck.error || 'Logótipo inválido.');
  }

  const iban1Check = validateAngolaIban(settings.company.iban1);
  if (!iban1Check.valid) {
    throw new Error(iban1Check.error || 'IBAN principal inválido.');
  }
  const iban2Check = validateAngolaIban(settings.company.iban2);
  if (!iban2Check.valid) {
    throw new Error(iban2Check.error || 'IBAN secundário inválido.');
  }

  const existingCompany = await getFromStore<CompanyRecord>('companies', companyId);
  if (!existingCompany) {
    throw new Error('Registo da empresa não encontrado na base local.');
  }

  const targetEnvironment: AgtOperationEnvironment =
    settings.agtEnvironment === 'PRODUCAO' || settings.company.agtEnvironment === 'PRODUCAO'
      ? 'PRODUCAO'
      : 'SIMULACAO';

  const normalizedProfile = normalizeCompanyMasterProfile({
    ...existingCompany.profile,
    ...settings.company,
    iban1: iban1Check.normalized || undefined,
    iban2: iban2Check.normalized || undefined,
    agtEnvironment: targetEnvironment,
    defaultEstablishmentId:
      settings.defaultEstablishmentId ||
      settings.company.defaultEstablishmentId ||
      existingCompany.profile.defaultEstablishmentId,
  });

  if (targetEnvironment === 'PRODUCAO') {
    if (
      !options?.isCloudSync &&
      existingCompany.id !== JAIMONA_COMPANY_ID &&
      !existingCompany.cloudRegistrationConfirmedAtIso
    ) {
      throw new Error(
        'O Modo Produção (AGT) exige conta Google autenticada e confirmação oficial de registo da empresa na Cloud.'
      );
    }
    const companySeries = seriesStorage.loadSeries(companyId);
    const completeness = evaluateCompanyMasterCompleteness(normalizedProfile, {
      series: companySeries,
      requireProductionSeriesCheck: true,
    });
    if (!completeness.readyForProductionEmission) {
      const reasons = [
        ...completeness.blockingIssues.map((b) => b.message),
        ...(completeness.fieldStatus.taxOffice !== 'ok'
          ? ['Informe a Repartição Fiscal de domicílio antes de activar o modo Produção.']
          : []),
      ];
      throw new Error(
        `Não é possível activar a emissão fiscal em Produção enquanto faltarem requisitos: ${reasons.join(' ')}`
      );
    }
  } else {
    const simCheck = evaluateCompanyMasterCompleteness(normalizedProfile);
    if (!simCheck.readyForSimulation) {
      throw new Error(
        'Preencha pelo menos a Denominação Social, Nome Comercial e um NIF válido para guardar a empresa.'
      );
    }
  }

  const now = new Date().toISOString();
  const updatedCompany: CompanyRecord = {
    ...existingCompany,
    id: companyId,
    normalizedNif: nifCheck.normalized,
    profile: normalizedProfile,
    syncState: settings.synced ? 'synced' : 'pending',
    synced: Boolean(settings.synced),
    updatedAtIso: now,
  };

  await putInStore('companies', updatedCompany);

  const scopedSettings: AppSettings = {
    ...settings,
    companyId,
    company: normalizedProfile,
    defaultEstablishmentId: normalizedProfile.defaultEstablishmentId,
    agtEnvironment: targetEnvironment,
    updatedAtIso: settings.updatedAtIso || now,
  };
  await putInStore('meta', { key: `app_settings:${companyId}`, value: scopedSettings });
  if (companyId === JAIMONA_COMPANY_ID) {
    await putInStore('meta', { key: 'app_settings', value: scopedSettings });
  }

  // Atualiza também a localidade do cliente Consumidor Final local quando a sede/estabelecimento muda
  const directCustId = getDirectCustomerIdForCompany(companyId);
  const existingDirect = await getFromStore<Customer>('customers', directCustId);
  if (existingDirect) {
    const est =
      normalizedProfile.establishments?.find(
        (e) => e.id === normalizedProfile.defaultEstablishmentId && e.active
      ) ||
      normalizedProfile.establishments?.find((e) => e.isHeadquarters && e.active) ||
      normalizedProfile.establishments?.find((e) => e.active);
    const nextDirectLocality = resolveEstablishmentLocality(normalizedProfile, est);
    if (nextDirectLocality && nextDirectLocality !== existingDirect.locality) {
      await putInStore('customers', {
        ...existingDirect,
        customerType: 'CONSUMIDOR_FINAL',
        countryCode: normalizedProfile.country || 'AO',
        ...(est?.province || normalizedProfile.province
          ? { province: est?.province || normalizedProfile.province }
          : {}),
        ...(est?.municipality || normalizedProfile.municipality
          ? { municipality: est?.municipality || normalizedProfile.municipality }
          : {}),
        locality: nextDirectLocality,
        address: `Venda a Balcão — ${nextDirectLocality}`,
        updatedAtIso: now,
      });
    }
  }

  return updatedCompany;
}

/**
 * Procedimento de Rollback seguro para repor o snapshot v1 pré-migração caso solicitado.
 */
export async function restorePreMulticompanySnapshot(): Promise<boolean> {
  const backupMeta = await getFromStore<{ key: string; value: PreMulticompanySnapshot }>(
    'meta',
    'backup_pre_multicompany_v1'
  );
  if (!backupMeta?.value) return false;

  const snap = backupMeta.value;
  for (const p of snap.products) {
    await putInStore('products', { ...p, companyId: JAIMONA_COMPANY_ID });
  }
  for (const c of snap.customers) {
    await putInStore('customers', { ...c, companyId: JAIMONA_COMPANY_ID });
  }
  for (const inv of snap.invoices) {
    await putInStore('invoices', { ...inv, companyId: JAIMONA_COMPANY_ID });
  }
  if (snap.settings) {
    await putInStore('meta', { key: 'app_settings', value: snap.settings });
    await putInStore('meta', {
      key: `app_settings:${JAIMONA_COMPANY_ID}`,
      value: { ...snap.settings, companyId: JAIMONA_COMPANY_ID },
    });
  }
  if (snap.posDraft) {
    await putInStore('meta', { key: 'pos_draft', value: snap.posDraft });
    await putInStore('meta', {
      key: `pos_draft:${JAIMONA_COMPANY_ID}`,
      value: { ...snap.posDraft, companyId: JAIMONA_COMPANY_ID },
    });
  }
  await putInStore('meta', { key: 'active_company_id', value: JAIMONA_COMPANY_ID });
  return true;
}

export const localDb = {
  saveCompany: (company: CompanyRecord) => putInStore('companies', company),
  deleteCompanyRollback: async (companyId: string) => {
    await deleteFromStore('companies', companyId);
    await deleteFromStore('customers', getDirectCustomerIdForCompany(companyId));
    const prods = await getAllByCompanyIndex<Product>('products', companyId);
    for (const p of prods) {
      await deleteFromStore('products', p.id);
    }
    const members = await getAllByCompanyIndex<CompanyMember>('company_members', companyId);
    for (const m of members) {
      await deleteFromStore('company_members', m.id);
    }
    const sessions = await getAllByCompanyIndex<CashSession>('cash_sessions', companyId);
    for (const s of sessions) {
      await deleteFromStore('cash_sessions', s.id);
    }
    const movements = await getAllByCompanyIndex<CashMovement>('cash_movements', companyId);
    for (const mv of movements) {
      await deleteFromStore('cash_movements', mv.id);
    }
    const stockMovs = await getAllByCompanyIndex<StockMovement>('stock_movements', companyId);
    for (const sm of stockMovs) {
      await deleteFromStore('stock_movements', sm.id);
    }
    const supList = await getAllByCompanyIndex<Supplier>('suppliers', companyId);
    for (const s of supList) {
      await deleteFromStore('suppliers', s.id);
    }
    const purList = await getAllByCompanyIndex<PurchaseRecord>('purchases', companyId);
    for (const pr of purList) {
      await deleteFromStore('purchases', pr.id);
    }
    await deleteProductPhotosByIndexSafe('by_company', [companyId]);
    await deleteFromStore('meta', `app_settings:${companyId}`);
  },
  getAllCompanies: () => getAllFromStore<CompanyRecord>('companies'),
  saveMember: (member: CompanyMember) =>
    putInStore('company_members', normalizeLegacyMember(member)),
  deleteMember: (id: string) => deleteFromStore('company_members', id),
  saveRole: (role: CompanyRoleDefinition) => putInStore('company_roles', role),
  deleteRole: (id: string) => deleteFromStore('company_roles', id),
  appendSecurityAudit: (entry: SecurityAuditEntry) =>
    putInStore('security_audit_logs', entry),
  getSecurityAuditsByCompany: (companyId: string) =>
    getAllByCompanyIndex<SecurityAuditEntry>('security_audit_logs', companyId),
  enqueueSync: (entry: SyncQueueEntry) => putInStore('sync_queue', entry),
  getSyncQueueByCompany: (companyId: string) =>
    getAllByCompanyIndex<SyncQueueEntry>('sync_queue', companyId),
  deleteSyncEntry: (id: string) => deleteFromStore('sync_queue', id),
  clearSyncQueueForEntity: async (
    companyId: string,
    entityType: SyncQueueEntry['entityType'],
    entityId: string
  ) => {
    const entries = await getAllByCompanyIndex<SyncQueueEntry>('sync_queue', companyId);
    const matchingIds = entries
      .filter((e) => e.entityType === entityType && e.entityId === entityId)
      .map((e) => e.id);
    if (matchingIds.length > 0) {
      await deleteBatchFromStore('sync_queue', matchingIds);
    }
  },
  getSyncConflicts: async (companyId: string): Promise<SyncConflictRecord[]> => {
    const resolvedId = String(companyId || '').trim();
    if (!resolvedId) return [];
    const entry = await getFromStore<{ key: string; value: SyncConflictRecord[] }>(
      'meta',
      `sync_conflicts:${resolvedId}`
    );
    return Array.isArray(entry?.value) ? entry.value : [];
  },
  saveSyncConflicts: (companyId: string, conflicts: SyncConflictRecord[]) => {
    const resolvedId = String(companyId || '').trim();
    if (!resolvedId) return Promise.resolve();
    return putInStore('meta', {
      key: `sync_conflicts:${resolvedId}`,
      value: conflicts.slice(0, 200),
    });
  },
  getSyncBaselines: async (companyId: string): Promise<SyncBaselineMap> => {
    const resolvedId = String(companyId || '').trim();
    if (!resolvedId) return {};
    const entry = await getFromStore<{ key: string; value: SyncBaselineMap }>(
      'meta',
      `sync_baselines:${resolvedId}`
    );
    return entry?.value && typeof entry.value === 'object' ? entry.value : {};
  },
  saveSyncBaselines: (companyId: string, baselines: SyncBaselineMap) => {
    const resolvedId = String(companyId || '').trim();
    if (!resolvedId) return Promise.resolve();
    return putInStore('meta', {
      key: `sync_baselines:${resolvedId}`,
      value: baselines,
    });
  },
  getCommittedCheckoutOps: async (companyId: string): Promise<CommittedCheckoutOpRecord[]> => {
    const resolvedId = String(companyId || '').trim();
    if (!resolvedId) return [];
    const entry = await getFromStore<{ key: string; value: CommittedCheckoutOpRecord[] }>(
      'meta',
      `committed_ops:${resolvedId}`
    );
    return Array.isArray(entry?.value) ? entry.value : [];
  },
  recordCommittedCheckoutOp: async (
    companyId: string,
    op: CommittedCheckoutOpRecord
  ): Promise<CommittedCheckoutOpRecord[]> => {
    const resolvedId = String(companyId || '').trim();
    if (!resolvedId) return [];
    const entry = await getFromStore<{ key: string; value: CommittedCheckoutOpRecord[] }>(
      'meta',
      `committed_ops:${resolvedId}`
    );
    const existing = Array.isArray(entry?.value) ? entry.value : [];
    const deduped = [op, ...existing.filter((x) => x.operationId !== op.operationId)].slice(0, 150);
    await putInStore('meta', {
      key: `committed_ops:${resolvedId}`,
      value: deduped,
    });
    return deduped;
  },
  requestDurableBrowserStorage: async (): Promise<boolean | null> => {
    try {
      if (typeof navigator !== 'undefined' && navigator.storage) {
        if (typeof navigator.storage.persisted === 'function') {
          const already = await navigator.storage.persisted();
          if (already) return true;
        }
        if (typeof navigator.storage.persist === 'function') {
          return await navigator.storage.persist();
        }
      }
    } catch {
      // Ignore unsupported storage persist API
    }
    return null;
  },
  saveProduct: (p: Product, companyId: string) => {
    const resolvedCompanyId = String(companyId || p.companyId || '').trim();
    if (!resolvedCompanyId) {
      return Promise.reject(new Error('Selecione ou cadastre uma empresa antes de guardar artigos.'));
    }
    const resolvedId =
      String(p.id || '').trim() || `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    return putInStore('products', { ...p, id: resolvedId, companyId: resolvedCompanyId });
  },
  saveProductsBatch: (products: Product[], companyId: string) => {
    const resolvedCompanyId = String(companyId || '').trim();
    if (!resolvedCompanyId) {
      return Promise.reject(new Error('Selecione ou cadastre uma empresa antes de importar artigos.'));
    }
    const prepared = products.map((p, idx) => ({
      ...p,
      id:
        String(p.id || '').trim() ||
        `prod_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      companyId: resolvedCompanyId,
    }));
    return putBatchInStore('products', prepared);
  },
  deleteProduct: async (id: string) => {
    await deleteFromStore('products', id);
    await deleteProductPhotosByIndexSafe('by_product', [id]);
  },
  deleteProductsBatch: async (ids: string[]) => {
    await deleteBatchFromStore('products', ids);
    await deleteProductPhotosByIndexSafe('by_product', ids);
  },
  getProductPhoto: (companyId: string, productId: string) =>
    getProductPhotoSafe(companyId, productId),
  getProductPhotosForIds: (companyId: string, productIds: string[]) =>
    getProductPhotosForIdsSafe(companyId, productIds),
  saveProductPhoto: (
    companyId: string,
    productId: string,
    blob: Blob,
    mimeType: ProductPhotoMimeType,
    options?: { sizePx?: number; fitMode?: 'contain' | 'crop' }
  ) => saveProductPhotoSafe(companyId, productId, blob, mimeType, options),
  deleteProductPhoto: (companyId: string, productId: string) =>
    deleteProductPhotoSafe(companyId, productId),
  deleteCompanyProductPhotos: (companyId: string) =>
    deleteProductPhotosByIndexSafe('by_company', [companyId]),
  saveCustomer: (c: Customer, companyId: string) => {
    const resolvedCompanyId = String(companyId || c.companyId || '').trim();
    if (!resolvedCompanyId) {
      return Promise.reject(new Error('Selecione ou cadastre uma empresa antes de guardar clientes.'));
    }
    const resolvedId =
      String(c.id || '').trim() || `cust_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    return putInStore('customers', { ...c, id: resolvedId, companyId: resolvedCompanyId });
  },
  saveCustomersBatch: (customers: Customer[], companyId: string) => {
    const resolvedCompanyId = String(companyId || '').trim();
    if (!resolvedCompanyId) {
      return Promise.reject(new Error('Selecione ou cadastre uma empresa antes de importar clientes.'));
    }
    const prepared = customers.map((c, idx) => ({
      ...c,
      id:
        String(c.id || '').trim() ||
        `cust_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      companyId: resolvedCompanyId,
    }));
    return putBatchInStore('customers', prepared);
  },
  deleteCustomer: (id: string) => deleteFromStore('customers', id),
  deleteCustomersBatch: (ids: string[]) => deleteBatchFromStore('customers', ids),
  saveInvoice: (inv: InvoiceRecord, companyId: string) => {
    const resolvedCompanyId = String(companyId || inv.companyId || '').trim();
    if (!resolvedCompanyId) {
      return Promise.reject(new Error('Selecione ou cadastre uma empresa antes de emitir faturas.'));
    }
    const resolvedId = String(inv.id || '').trim() || generateUniqueEntityId('inv');
    return putInStore('invoices', { ...inv, id: resolvedId, companyId: resolvedCompanyId });
  },
  saveCashSession: (session: CashSession, companyId: string) => {
    const resolvedCompanyId = String(companyId || session.companyId || '').trim();
    if (!resolvedCompanyId) {
      return Promise.reject(new Error('Selecione ou cadastre uma empresa antes de abrir caixa.'));
    }
    const resolvedId =
      String(session.id || '').trim() ||
      `csess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    return putInStore('cash_sessions', {
      ...session,
      id: resolvedId,
      companyId: resolvedCompanyId,
    });
  },
  saveCashMovement: (movement: CashMovement, companyId: string) => {
    const resolvedCompanyId = String(companyId || movement.companyId || '').trim();
    if (!resolvedCompanyId) {
      return Promise.reject(
        new Error('Selecione ou cadastre uma empresa antes de registar movimentos de caixa.')
      );
    }
    const resolvedId =
      String(movement.id || '').trim() ||
      `cmov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    return putInStore('cash_movements', {
      ...movement,
      id: resolvedId,
      companyId: resolvedCompanyId,
    });
  },
  saveStockMovement: (movement: StockMovement, companyId: string) => {
    const resolvedCompanyId = String(companyId || movement.companyId || '').trim();
    if (!resolvedCompanyId) {
      return Promise.reject(
        new Error('Selecione ou cadastre uma empresa antes de registar movimentos de stock.')
      );
    }
    const resolvedId =
      String(movement.id || '').trim() ||
      `smov_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    return putInStore('stock_movements', {
      ...movement,
      id: resolvedId,
      companyId: resolvedCompanyId,
    });
  },
  saveSupplier: (supplier: Supplier, companyId: string) => {
    const resolvedCompanyId = String(companyId || supplier.companyId || '').trim();
    if (!resolvedCompanyId) {
      return Promise.reject(
        new Error('Selecione ou cadastre uma empresa antes de guardar fornecedores.')
      );
    }
    const resolvedId =
      String(supplier.id || '').trim() ||
      `sup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    return putInStore('suppliers', {
      ...supplier,
      id: resolvedId,
      companyId: resolvedCompanyId,
    });
  },
  deleteSupplier: (id: string) => deleteFromStore('suppliers', id),
  savePurchase: (purchase: PurchaseRecord, companyId: string) => {
    const resolvedCompanyId = String(companyId || purchase.companyId || '').trim();
    if (!resolvedCompanyId) {
      return Promise.reject(
        new Error('Selecione ou cadastre uma empresa antes de registar compras.')
      );
    }
    const resolvedId =
      String(purchase.id || '').trim() ||
      `pur_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    return putInStore('purchases', {
      ...purchase,
      id: resolvedId,
      companyId: resolvedCompanyId,
    });
  },
  saveSettings: (
    settings: AppSettings,
    companyId: string,
    options?: { isCloudSync?: boolean }
  ) => saveCompanySettingsScoped(companyId, settings, options),
  savePosDraft: (draft: PosWorkspaceDraft, companyId: string) => {
    const resolvedCompanyId = String(companyId || draft.companyId || '').trim();
    if (!resolvedCompanyId) return Promise.resolve();
    return putInStore('meta', {
      key: `pos_draft:${resolvedCompanyId}`,
      value: { ...draft, companyId: resolvedCompanyId },
    });
  },
  getSuspendedSales: async (companyId: string): Promise<SuspendedSale[]> => {
    const resolvedId = String(companyId || '').trim();
    if (!resolvedId) return [];
    const entry = await getFromStore<{ key: string; value: SuspendedSale[] }>(
      'meta',
      `suspended_sales:${resolvedId}`
    );
    return Array.isArray(entry?.value) ? entry.value : [];
  },
  saveSuspendedSales: (sales: SuspendedSale[], companyId: string) => {
    const resolvedId = String(companyId || '').trim();
    if (!resolvedId) return Promise.resolve();
    return putInStore('meta', {
      key: `suspended_sales:${resolvedId}`,
      value: sales.slice(0, 25),
    });
  },
  getPreMigrationSnapshot: async (): Promise<PreMulticompanySnapshot | null> => {
    const m = await getFromStore<{ key: string; value: PreMulticompanySnapshot }>(
      'meta',
      'backup_pre_multicompany_v1'
    );
    return m?.value || null;
  },
  getTerminalAnonTrial: (nowIso?: string) => loadMergedTerminalAnonTrial(nowIso),
  touchTerminalAnonTrialNow: async (
    candidateIso = new Date().toISOString()
  ): Promise<AnonymousTerminalTrialRecord | null> => {
    const current = await loadMergedTerminalAnonTrial(candidateIso);
    if (!current) return null;
    const nextMax = maxIsoTimestamp(current.maxObservedIso, candidateIso);
    if (nextMax === current.maxObservedIso) return current;
    return persistTerminalAnonTrialRecord({
      ...current,
      maxObservedIso: nextMax,
      updatedAtIso: nextMax,
    });
  },
  incrementTerminalAnonTrialDocument: async (
    companyId: string,
    emittedAtIso = new Date().toISOString()
  ): Promise<AnonymousTerminalTrialRecord> => {
    const current = await loadMergedTerminalAnonTrial(emittedAtIso);
    const nextMax = maxIsoTimestamp(current?.maxObservedIso, emittedAtIso);
    const next: AnonymousTerminalTrialRecord = {
      anonTrialStartedAtIso: current?.anonTrialStartedAtIso || emittedAtIso,
      anonDocumentsCount: (current?.anonDocumentsCount ?? 0) + 1,
      anonTrialCompanyId: current?.anonTrialCompanyId || companyId,
      maxObservedIso: nextMax,
      ...(current?.registeredUid ? { registeredUid: current.registeredUid } : {}),
      ...(current?.registeredEmail ? { registeredEmail: current.registeredEmail } : {}),
      ...(current?.registeredCompanyId
        ? { registeredCompanyId: current.registeredCompanyId }
        : {}),
      ...(current?.registeredAtIso ? { registeredAtIso: current.registeredAtIso } : {}),
      updatedAtIso: nextMax,
    };
    return persistTerminalAnonTrialRecord(next);
  },
  markTerminalAnonTrialRegistered: async (params: {
    uid: string;
    email?: string;
    companyId: string;
    confirmedAtIso: string;
  }): Promise<AnonymousTerminalTrialRecord> => {
    const current = await loadMergedTerminalAnonTrial(params.confirmedAtIso);
    const nextMax = maxIsoTimestamp(current?.maxObservedIso, params.confirmedAtIso);
    const next: AnonymousTerminalTrialRecord = {
      anonTrialStartedAtIso: current?.anonTrialStartedAtIso || params.confirmedAtIso,
      anonDocumentsCount: current?.anonDocumentsCount ?? 0,
      anonTrialCompanyId: current?.anonTrialCompanyId || params.companyId,
      maxObservedIso: nextMax,
      registeredUid: params.uid,
      ...(params.email ? { registeredEmail: params.email } : {}),
      registeredCompanyId: params.companyId,
      registeredAtIso: params.confirmedAtIso,
      updatedAtIso: nextMax,
    };
    return persistTerminalAnonTrialRecord(next);
  },
  resetTerminalAnonTrialForTests: async (): Promise<void> => {
    await deleteFromStore('meta', ANON_TRIAL_META_KEY).catch(() => null);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(ANON_TRIAL_LOCALSTORAGE_KEY);
      }
    } catch {
      // ignore
    }
  },
  ensureDevSandboxTenantPresent,
  resetDevSandboxTenant,
};
