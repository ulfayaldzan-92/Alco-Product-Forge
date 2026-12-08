import { useEffect, useState } from 'react';
import { desktopDatabase } from '../lib/forgeBackup';

const button = 'rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2 disabled:opacity-50';

export function LocalBackupPanel({ projectId, onRestore, isSaved }: {
  projectId: string | null;
  onRestore: () => Promise<boolean>;
  isSaved: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function checkFolder() {
    const folder = await desktopDatabase!.backupFolder('inspect');
    setMissing(folder.state === 'missing');
  }

  useEffect(() => {
    checkFolder().catch(reason => setError(String(reason.message || reason)));
  }, []);

  async function run(action: () => Promise<string | void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      setMessage(await action() || '');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      await checkFolder().catch(reason => setError(current => current || String(reason.message || reason)));
      setBusy(false);
    }
  }

  return (
    <section aria-label="Backup Lokal" className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
      <h2 className="font-bold">Backup Lokal</h2>
      <p>Jangan hapus atau pindahkan folder backup sembarangan. Salin cadangan ke perangkat atau media lain. File JSON tidak terenkripsi.</p>
      {missing && <p role="alert">Folder backup hilang. Membuat ulang folder tidak mengembalikan file cadangan lama.</p>}
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={busy || missing || !isSaved || !projectId}
          onClick={() => run(async () => 'Backup tersimpan di ' + await desktopDatabase!.saveBackup('project', projectId!))}>Backup Proyek</button>
        <button className={button} disabled={busy || missing || !isSaved}
          onClick={() => run(async () => 'Backup tersimpan di ' + await desktopDatabase!.saveBackup('full'))}>Backup Keseluruhan Data</button>
        <button className={button} disabled={busy || !isSaved}
          onClick={() => run(async () => { if (await onRestore()) return 'Restore berhasil diverifikasi.'; })}>Restore</button>
        <button className={button} disabled={busy || missing}
          onClick={() => run(async () => { await desktopDatabase!.backupFolder('open'); })}>Buka Folder Backup</button>
        {missing && <button className={button} disabled={busy}
          onClick={() => run(async () => { await desktopDatabase!.backupFolder('recreate'); })}>Buat Ulang Folder</button>}
      </div>
      {message && <p role="status" className="break-all">{message}</p>}
      {error && <p role="alert" className="text-[var(--error)]">{error}</p>}
    </section>
  );
}
