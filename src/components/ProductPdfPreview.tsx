import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createProductPdfArtifactLoader, type PdfExportOptions, type PdfArtifact } from '../lib/documentPdf';

export function useProductPdfPreview(showError: () => void) {
  const [loadPdf] = useState(() => createProductPdfArtifactLoader());
  const [preview, setPreview] = useState<PdfArtifact | null>(null);
  const [previewPending, setPreviewPending] = useState(false);

  async function openPreview(options: PdfExportOptions) {
    setPreviewPending(true);
    try {
      setPreview(await loadPdf(options));
    } catch {
      showError();
    } finally {
      setPreviewPending(false);
    }
  }

  return { loadPdf, preview, previewPending, openPreview, closePreview: () => setPreview(null) };
}

export function ProductPdfPreview({ artifact, onClose }: { artifact: PdfArtifact; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const element = dialog.current!;
    const iframe = frame.current!;
    const url = URL.createObjectURL(new Blob([new Uint8Array(artifact.bytes)], { type: artifact.mimeType }));
    iframe.src = url;
    element.showModal();
    return () => {
      iframe.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }, [artifact]);

  return createPortal(
    <dialog ref={dialog} onClose={onClose} aria-label="Pratinjau PDF"
      className="m-auto w-[min(95vw,1000px)] rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-[var(--text)] backdrop:bg-black/55">
      <div className="mb-2 flex items-center justify-between gap-4">
        <p className="min-w-0 truncate text-sm font-semibold">{artifact.filename} · {artifact.pageCount} halaman</p>
        <form method="dialog"><button className="rounded border px-3 py-1 text-sm">Tutup</button></form>
      </div>
      <iframe ref={frame} title="Pratinjau dokumen PDF" className="h-[75vh] w-full rounded border border-[var(--border)]" />
    </dialog>, document.body
  );
}
