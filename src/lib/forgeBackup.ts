import type { Product, Project } from '../types';

const APP_ID = 'ai.alco.productforge';

export function makeBackup(projects: Project[], products: Product[]) {
  return { appId: APP_ID, schemaVersion: 1, projects, products };
}

export type ForgeBackup = ReturnType<typeof makeBackup>;
type DesktopDatabase = {
  loadDatabase: () => Promise<ForgeBackup | null>;
  saveDatabase: (data: ForgeBackup) => Promise<ForgeBackup>;
  resolveProjectOutput: (projectId: string, category?: 'Produk' | 'Media Iklan' | 'Media Konten') =>
    Promise<{ location: string; binding: string }>;
  saveProjectOutputFile?: (request: {
    projectId: string;
    category: 'Produk' | 'Media Iklan' | 'Media Konten';
    filename: string;
    bytes: Uint8Array;
    expectedEcosystemProjectId?: string;
    expectedBinding?: string;
  }) => Promise<{
    location: string;
    directory: string;
    filename: string;
    binding: string;
    bytesWritten: number;
    sha256: string;
  }>;
  openProjectOutput: (projectId: string) => Promise<{ location: string; binding: string }>;
  backupFolder: {
    (action: 'inspect'): Promise<{ location: string; state: 'first' | 'missing' | 'ready' }>;
    (action: 'open' | 'recreate'): Promise<unknown>;
  };
  saveBackup: (kind: 'project' | 'full', projectId?: string) => Promise<string>;
  restoreBackup: (expected: ForgeBackup) => Promise<ForgeBackup | null>;
};

export const desktopDatabase = typeof window === 'undefined' ? undefined :
  (window as Window & { alcoProductForge?: DesktopDatabase }).alcoProductForge;

export function parseBackup(data: ForgeBackup): ForgeBackup {
  const nonempty = (value: unknown) => typeof value === 'string' && !!value.trim();
  const validRows = <T extends { id: string }>(rows: T[], valid: (row: T) => boolean) =>
    Array.isArray(rows) && rows.every(row => row && nonempty(row.id) && valid(row)) &&
      new Set(rows.map(row => row.id)).size === rows.length;
  if (data?.appId !== APP_ID || data.schemaVersion !== 1 ||
      !validRows(data.projects, row => nonempty(row.name) && !!row.brandIntelligence &&
        typeof row.brandIntelligence === 'object' && !Array.isArray(row.brandIntelligence)) ||
      !validRows(data.products, row => nonempty(row.projectId) && nonempty(row.title) &&
        nonempty(row.type) && typeof row.content === 'string')) {
    throw new Error('Format backup database Product Forge tidak valid.');
  }
  return makeBackup(data.projects, data.products);
}

export function mergeDatabase(active: ForgeBackup, incoming: ForgeBackup) {
  const canonical = (value: unknown) => JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
      : item);
  function merge<T extends { id: string }>(existing: T[], restored: T[]) {
    const byId = new Map(existing.map(row => [row.id, row]));
    for (const row of restored) {
      if (byId.has(row.id) && canonical(byId.get(row.id)) !== canonical(row)) {
        throw new Error('Ada ID proyek atau produk yang sama dengan isi berbeda. Data aktif tidak ditimpa.');
      }
      byId.set(row.id, row);
    }
    return [...byId.values()];
  }
  return makeBackup(merge(active.projects, incoming.projects), merge(active.products, incoming.products));
}

export function restoreWebDatabase(storage: Storage, data: ForgeBackup) {
  const projectsKey = 'alco_forge_projects_v2';
  const productsKey = 'alco_forge_products_v2';
  const projects = JSON.stringify(data.projects);
  const products = JSON.stringify(data.products);
  const previousProjects = storage.getItem(projectsKey);
  storage.setItem(projectsKey, projects);
  try {
    storage.setItem(productsKey, products);
  } catch (error) {
    if (previousProjects === null) storage.removeItem(projectsKey);
    else storage.setItem(projectsKey, previousProjects);
    throw error;
  }
}
