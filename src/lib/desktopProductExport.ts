/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Product, Project } from '../types';
import type { ExportFilePayload } from './documentExports';
import { desktopDatabase, makeBackup, type ForgeBackup } from './forgeBackup';

export interface ProjectExportSnapshot {
  projectId: string;
  projectName: string;
  ecosystemProjectId?: string;
  projectOutputBinding?: string;
  sourceCreativeProjectId?: string;
}

export interface DesktopSavedOutputResult {
  location: string;
  directory: string;
  filename: string;
  binding: string;
  bytesWritten: number;
  sha256: string;
  metadataSyncError?: string;
}

export type DesktopProductOutputSaver = (
  snapshot: ProjectExportSnapshot,
  payload: ExportFilePayload
) => Promise<DesktopSavedOutputResult>;

export function captureProjectExportSnapshot(project: Project): ProjectExportSnapshot {
  return {
    projectId: project.id,
    projectName: project.name,
    ecosystemProjectId: project.ecosystemProjectId,
    projectOutputBinding: project.projectOutputBinding,
    sourceCreativeProjectId: project.sourceCreativeProjectId,
  };
}

export interface DesktopOutputBridge {
  saveDatabase: (data: ForgeBackup) => Promise<ForgeBackup>;
  resolveProjectOutput: (
    projectId: string,
    category?: 'Produk' | 'Media Iklan' | 'Media Konten'
  ) => Promise<{ location: string; binding: string }>;
  saveProjectOutputFile?: (request: {
    projectId: string;
    category: 'Produk' | 'Media Iklan' | 'Media Konten';
    filename: string;
    bytes: Uint8Array;
    expectedEcosystemProjectId?: string;
    expectedBinding?: string;
  }) => Promise<DesktopSavedOutputResult>;
}

export interface ExecuteDesktopProductSaveParams {
  snapshot: ProjectExportSnapshot;
  payload: ExportFilePayload;
  output: DesktopOutputBridge;
  awaitPendingWrites: () => Promise<{
    projects: Project[];
    products: Product[];
    restoringDesktop: boolean;
    pendingWritesCount: number;
    savedDesktopState: string;
  }>;
  onVerifiedDatabaseUpdate: (saved: ForgeBackup, rawSerialized: string, patchedProject: Project) => void;
  generateUuid: () => string;
  afterFileSaved?: (saved: DesktopSavedOutputResult, project: Project) => Promise<void>;
}

export async function executeDesktopProductSave({
  snapshot,
  payload,
  output,
  awaitPendingWrites,
  onVerifiedDatabaseUpdate,
  generateUuid,
  afterFileSaved,
}: ExecuteDesktopProductSaveParams): Promise<DesktopSavedOutputResult> {
  if (!output?.saveProjectOutputFile) {
    throw new Error('Mekanisme penyimpanan file desktop belum tersedia.');
  }

  const state = await awaitPendingWrites();
  if (state.pendingWritesCount > 0 || state.restoringDesktop) {
    throw new Error('Database proyek masih menyimpan perubahan. Coba kembali.');
  }

  const currentSnapshot = makeBackup(state.projects, state.products);
  if (state.savedDesktopState !== JSON.stringify(currentSnapshot)) {
    throw new Error('Database proyek belum tersimpan terverifikasi.');
  }

  const targetProject = currentSnapshot.projects.find((p) => p.id === snapshot.projectId);
  if (!targetProject) {
    throw new Error('Proyek sumber ekspor tidak ditemukan di database.');
  }

  if (snapshot.ecosystemProjectId !== undefined) {
    if (
      !targetProject.ecosystemProjectId ||
      targetProject.ecosystemProjectId.toLowerCase() !== snapshot.ecosystemProjectId.toLowerCase()
    ) {
      throw new Error('HOLD: Identitas ekosistem proyek berubah selama proses ekspor.');
    }
  } else if (targetProject.ecosystemProjectId !== undefined) {
    throw new Error('HOLD: Identitas ekosistem proyek berubah sebelum penyimpanan.');
  }

  if (snapshot.projectOutputBinding !== undefined) {
    if (targetProject.projectOutputBinding !== snapshot.projectOutputBinding) {
      throw new Error(
        `HOLD: Binding folder proyek berubah dari "${snapshot.projectOutputBinding}" menjadi "${
          targetProject.projectOutputBinding ?? '(kosong)'
        }" sebelum penyimpanan.`
      );
    }
  } else if (targetProject.projectOutputBinding !== undefined) {
    throw new Error(
      `HOLD: Binding folder proyek berubah selama proses ekspor (${targetProject.projectOutputBinding}).`
    );
  }

  let workingBackup = currentSnapshot;
  let workingProject = targetProject;

  const persistProjectPatch = async (
    patch: Partial<Pick<Project, 'ecosystemProjectId' | 'projectOutputBinding'>>
  ) => {
    const next = makeBackup(
      workingBackup.projects.map((p) => (p.id === snapshot.projectId ? { ...p, ...patch } : p)),
      workingBackup.products
    );
    const saved = await output.saveDatabase(next);
    const expected = next.projects.find((p) => p.id === snapshot.projectId);
    const actual = saved.projects.find((p) => p.id === snapshot.projectId);
    if (!expected || !actual || JSON.stringify(actual) !== JSON.stringify(expected)) {
      throw new Error('Metadata folder proyek gagal diverifikasi.');
    }
    workingBackup = saved;
    workingProject = actual;
    onVerifiedDatabaseUpdate(saved, JSON.stringify(saved), actual);
  };

  // Lazy initialization for standalone projects without ecosystemProjectId or binding.
  // Legacy ACS projects without ecosystemProjectId must still hold.
  if (workingProject.ecosystemProjectId === undefined) {
    if (workingProject.sourceCreativeProjectId) {
      throw new Error('HOLD: Proyek ACS legacy menunggu identitas ekosistem yang terverifikasi.');
    }
    await persistProjectPatch({ ecosystemProjectId: generateUuid() });
  }

  // Ensure folder binding is resolved, persisted, and verified in database BEFORE publishing the file.
  if (workingProject.projectOutputBinding === undefined) {
    const resolved = await output.resolveProjectOutput(snapshot.projectId);
    if (!resolved?.binding) {
      throw new Error('HOLD: Binding folder proyek gagal dibuat.');
    }
    await persistProjectPatch({ projectOutputBinding: resolved.binding });
  }

  const savedFile = await output.saveProjectOutputFile({
    projectId: snapshot.projectId,
    category: 'Produk',
    filename: payload.filename,
    bytes: payload.bytes,
    expectedEcosystemProjectId: workingProject.ecosystemProjectId,
    expectedBinding: workingProject.projectOutputBinding,
  });

  // File has already been written and verified on disk at savedFile.location.
  // Any subsequent metadata mismatch or metadata write failure MUST report the saved path honestly
  // and warn against re-exporting to prevent duplicate files.
  try {
    if (savedFile.binding && savedFile.binding !== workingProject.projectOutputBinding) {
      await persistProjectPatch({ projectOutputBinding: savedFile.binding });
    }
    if (afterFileSaved) {
      await afterFileSaved(savedFile, workingProject);
    }
  } catch (metadataError) {
    const reason =
      metadataError instanceof Error ? metadataError.message : 'Metadata gagal diperbarui.';
    return {
      ...savedFile,
      metadataSyncError: reason,
    };
  }

  return savedFile;
}

export interface DeliverProductExportParams {
  projectSnapshot: ProjectExportSnapshot;
  formatLabel: string;
  buildPayload: () => Promise<ExportFilePayload> | ExportFilePayload;
  saveToDesktop?: DesktopProductOutputSaver;
  triggerBrowserDownload: (payload: ExportFilePayload) => void;
  showNotification: (msg: string, type: 'success' | 'error' | 'info') => void;
  hasDesktopRuntime?: boolean;
}

export type DeliverProductExportOutcome =
  | { mode: 'desktop'; status: 'saved'; result: DesktopSavedOutputResult }
  | {
      mode: 'desktop';
      status: 'saved_metadata_failed';
      result: DesktopSavedOutputResult;
      error: string;
    }
  | { mode: 'browser'; status: 'download_started'; filename: string }
  | { mode: 'desktop' | 'browser'; status: 'failed'; error: string };

export async function deliverProductExport({
  projectSnapshot,
  formatLabel,
  buildPayload,
  saveToDesktop,
  triggerBrowserDownload,
  showNotification,
  hasDesktopRuntime = Boolean(desktopDatabase),
}: DeliverProductExportParams): Promise<DeliverProductExportOutcome> {
  showNotification(`Membuat file ${formatLabel}...`, 'info');

  let payload: ExportFilePayload;
  try {
    payload = await buildPayload();
    if (!payload || !payload.filename || !payload.bytes || payload.bytes.byteLength === 0) {
      throw new Error(`File ${formatLabel} kosong atau tidak valid.`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : `Gagal membuat file ${formatLabel}.`;
    showNotification(`Pembuatan ${formatLabel} gagal: ${message}`, 'error');
    return { mode: hasDesktopRuntime ? 'desktop' : 'browser', status: 'failed', error: message };
  }

  if (hasDesktopRuntime || saveToDesktop) {
    if (!saveToDesktop) {
      const message = 'Mekanisme penyimpanan output desktop belum tersedia atau diblokir.';
      showNotification(`Penyimpanan ${formatLabel} gagal: ${message}`, 'error');
      return { mode: 'desktop', status: 'failed', error: message };
    }

    try {
      const saved = await saveToDesktop(projectSnapshot, payload);
      if (!saved || !saved.location || saved.bytesWritten !== payload.bytes.byteLength) {
        throw new Error('Verifikasi penyimpanan file desktop tidak lengkap.');
      }
      if (saved.metadataSyncError) {
        showNotification(
          `File ${formatLabel} sudah tersimpan di: ${saved.location}, tetapi metadata binding gagal diperbarui (${saved.metadataSyncError}). Jangan export ulang agar tidak terjadi duplikasi file.`,
          'error'
        );
        return {
          mode: 'desktop',
          status: 'saved_metadata_failed',
          result: saved,
          error: saved.metadataSyncError,
        };
      }
      showNotification(
        `File ${formatLabel} berhasil disimpan ke: ${saved.location}`,
        'success'
      );
      return { mode: 'desktop', status: 'saved', result: saved };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : `Gagal menyimpan ${formatLabel} ke folder proyek.`;
      showNotification(`Penyimpanan ${formatLabel} gagal: ${message}`, 'error');
      return { mode: 'desktop', status: 'failed', error: message };
    }
  }

  try {
    triggerBrowserDownload(payload);
    showNotification(
      `File ${formatLabel} ("${payload.filename}") berhasil dibuat. Unduhan dimulai — periksa folder unduhan browser Anda.`,
      'info'
    );
    return { mode: 'browser', status: 'download_started', filename: payload.filename };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : `Gagal memulai unduhan ${formatLabel}.`;
    showNotification(`Unduhan ${formatLabel} gagal: ${message}`, 'error');
    return { mode: 'browser', status: 'failed', error: message };
  }
}
