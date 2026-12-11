/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Project } from '../types';
import type { ExportFilePayload } from './documentExports';
import { desktopDatabase } from './forgeBackup';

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
      if (
        !saved ||
        !saved.location ||
        saved.bytesWritten !== payload.bytes.byteLength
      ) {
        throw new Error('Verifikasi penyimpanan file desktop tidak lengkap.');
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
