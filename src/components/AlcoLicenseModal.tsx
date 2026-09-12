/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * ALCO License Manager Modal
 * Implements ALCO APP STANDARD v2.2 License Protocol
 */

import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  ShieldAlert, 
  Key, 
  Copy, 
  Check, 
  RefreshCw, 
  ExternalLink, 
  Info, 
  Trash2,
  Lock,
  Cpu,
  User,
  Mail,
  FileText,
  X
} from 'lucide-react';
import { 
  ALCO_APP_ID, 
  ALCO_APP_NAME, 
  ALCO_APP_VERSION,
  LicensePayload, 
  createRequestCodeV2, 
  verifyLicenseCode, 
  savePersistentLicense, 
  removePersistentLicense 
} from '../lib/alcoLicense';

interface AlcoLicenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  deviceId: string;
  activeLicense: LicensePayload | null;
  onLicenseUpdated: (license: LicensePayload | null) => void;
  showNotification: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export const AlcoLicenseModal: React.FC<AlcoLicenseModalProps> = ({
  isOpen,
  onClose,
  deviceId,
  activeLicense,
  onLicenseUpdated,
  showNotification,
}) => {
  const [activeTab, setActiveTab] = useState<'status' | 'request' | 'activate'>('status');

  // Request Code form states
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [generatedRequestCode, setGeneratedRequestCode] = useState('');
  const [copiedRequest, setCopiedRequest] = useState(false);
  const [copiedDeviceId, setCopiedDeviceId] = useState(false);

  // Activation form states
  const [licenseInput, setLicenseInput] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [activationError, setActivationError] = useState<string | null>(null);

  useEffect(() => {
    if (activeLicense) {
      setActiveTab('status');
    } else {
      setActiveTab('request');
    }
  }, [activeLicense, isOpen]);

  if (!isOpen) return null;

  const handleCopyDeviceId = async () => {
    await navigator.clipboard.writeText(deviceId);
    setCopiedDeviceId(true);
    setTimeout(() => setCopiedDeviceId(false), 2000);
    showNotification('Device ID berhasil disalin ke clipboard.', 'success');
  };

  const handleGenerateRequestCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !customerEmail.trim()) {
      showNotification('Harap masukkan Nama dan Email pemesan.', 'error');
      return;
    }

    const result = createRequestCodeV2(customerName, customerEmail, deviceId, notes);
    setGeneratedRequestCode(result.requestCode);
    showNotification('Request Code v2 berhasil dibuat! Salin dan kirimkan ke Aladzan Corpora.', 'success');
  };

  const handleCopyRequestCode = async () => {
    if (!generatedRequestCode) return;
    await navigator.clipboard.writeText(generatedRequestCode);
    setCopiedRequest(true);
    setTimeout(() => setCopiedRequest(false), 2000);
    showNotification('Request Code v2 tersalin. Kirimkan ke pihak Aladzan Corpora.', 'success');
  };

  const handleActivateLicense = async () => {
    const trimmed = licenseInput.trim();
    if (!trimmed) {
      setActivationError('Tempelkan License Code terlebih dahulu.');
      return;
    }

    setIsVerifying(true);
    setActivationError(null);

    try {
      const result = await verifyLicenseCode(trimmed, deviceId);
      if (result.valid && result.payload) {
        await savePersistentLicense(trimmed);
        onLicenseUpdated(result.payload);
        setLicenseInput('');
        setActiveTab('status');
        showNotification(`Lisensi ${result.payload.plan.toUpperCase()} berhasil diaktifkan secara permanen!`, 'success');
      } else {
        setActivationError(result.error || 'Verifikasi lisensi gagal.');
        showNotification(result.error || 'Lisensi tidak valid.', 'error');
      }
    } catch (err: any) {
      const msg = err?.message || 'Terjadi kesalahan saat memverifikasi lisensi.';
      setActivationError(msg);
      showNotification(msg, 'error');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleDeactivate = async () => {
    if (confirm('Apakah Anda yakin ingin menghapus lisensi dari perangkat ini?')) {
      await removePersistentLicense();
      onLicenseUpdated(null);
      setActiveTab('activate');
      showNotification('Lisensi telah dinonaktifkan dari perangkat ini.', 'info');
    }
  };

  return (
    <div className="fixed inset-0 z-[350] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-2xl rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 md:p-8 shadow-2xl space-y-6 max-h-[90vh] overflow-y-auto">
        
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[var(--border)] pb-4">
          <div className="flex items-center gap-3">
            <div className={`p-3 rounded-2xl ${activeLicense ? 'bg-[var(--success)]/15 text-[var(--success)]' : 'bg-[var(--accent)]/15 text-[var(--accent)]'}`}>
              {activeLicense ? <ShieldCheck className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-xl font-bold text-[var(--text)]">Lisensi ALCO Standard</h2>
                <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-[var(--surface3)] text-[var(--text2)]">
                  v2.2
                </span>
              </div>
              <p className="text-xs text-[var(--text3)]">
                {ALCO_APP_NAME} • App ID: <code className="font-mono text-[var(--text2)]">{ALCO_APP_ID}</code>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-[var(--text3)] hover:text-[var(--text)] hover:bg-[var(--surface2)] transition-colors"
            title="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Device ID Banner */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--surface2)] border border-[var(--border)]">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-4 h-4 text-[var(--accent)] shrink-0" />
            <div>
              <p className="text-[10px] uppercase font-bold tracking-wider text-[var(--text3)]">Device Fingerprint ID</p>
              <p className="font-mono text-xs font-bold text-[var(--text)] tracking-wider">{deviceId || 'Memuat ID...'}</p>
            </div>
          </div>
          <button
            onClick={handleCopyDeviceId}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface3)] text-[11px] font-semibold text-[var(--text2)] transition-all shrink-0"
          >
            {copiedDeviceId ? <Check className="w-3.5 h-3.5 text-[var(--success)]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedDeviceId ? 'Tersalin' : 'Salin Device ID'}</span>
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-[var(--border)] gap-1">
          <button
            onClick={() => setActiveTab('status')}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${
              activeTab === 'status'
                ? 'border-[var(--accent)] text-[var(--accent)]'
                : 'border-transparent text-[var(--text3)] hover:text-[var(--text2)]'
            }`}
          >
            Status Lisensi
          </button>
          <button
            onClick={() => setActiveTab('request')}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${
              activeTab === 'request'
                ? 'border-[var(--accent)] text-[var(--accent)]'
                : 'border-transparent text-[var(--text3)] hover:text-[var(--text2)]'
            }`}
          >
            Buat Request Code v2
          </button>
          <button
            onClick={() => setActiveTab('activate')}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${
              activeTab === 'activate'
                ? 'border-[var(--accent)] text-[var(--accent)]'
                : 'border-transparent text-[var(--text3)] hover:text-[var(--text2)]'
            }`}
          >
            Aktivasi License Code
          </button>
        </div>

        {/* Tab 1: Status */}
        {activeTab === 'status' && (
          <div className="space-y-4">
            {activeLicense ? (
              <div className="rounded-2xl border border-[var(--success)]/30 bg-[var(--success)]/5 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[var(--success)]" />
                    <span className="text-xs font-bold uppercase tracking-wider text-[var(--success)]">
                      LISENSI AKTIF & TERVERIFIKASI
                    </span>
                  </div>
                  <span className="text-[10px] px-2.5 py-1 rounded-full font-bold bg-[var(--success)] text-white uppercase tracking-wider">
                    {activeLicense.plan}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                    <p className="text-[10px] font-bold text-[var(--text3)] uppercase">Tipe Lisensi</p>
                    <p className="font-semibold text-[var(--text)] capitalize mt-0.5">
                      {activeLicense.licenseType === 'lifetime' ? 'Seumur Hidup (Lifetime)' : 'Berlangganan (Subscription)'}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                    <p className="text-[10px] font-bold text-[var(--text3)] uppercase">Masa Berlaku</p>
                    <p className="font-semibold text-[var(--text)] mt-0.5">
                      {activeLicense.expiresAt 
                        ? new Date(activeLicense.expiresAt).toLocaleDateString('id-ID', { dateStyle: 'long' })
                        : 'Permanen / Tanpa Batas'}
                    </p>
                  </div>
                  {activeLicense.customerName && (
                    <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                      <p className="text-[10px] font-bold text-[var(--text3)] uppercase">Pemegang Lisensi</p>
                      <p className="font-semibold text-[var(--text)] mt-0.5">{activeLicense.customerName}</p>
                    </div>
                  )}
                  <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                    <p className="text-[10px] font-bold text-[var(--text3)] uppercase">License ID</p>
                    <p className="font-mono text-[11px] font-semibold text-[var(--text2)] truncate mt-0.5">
                      {activeLicense.licenseId}
                    </p>
                  </div>
                </div>

                {activeLicense.features && activeLicense.features.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border)]">
                    <p className="text-[10px] font-bold uppercase text-[var(--text3)] mb-1.5">Fitur Terbuka</p>
                    <div className="flex flex-wrap gap-1.5">
                      {activeLicense.features.map((feat, idx) => (
                        <span key={idx} className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-[var(--surface)] border border-[var(--border)] text-[var(--text2)]">
                          ✓ {feat}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-2 flex justify-end">
                  <button
                    onClick={handleDeactivate}
                    className="flex items-center gap-1.5 text-xs text-[var(--error)] hover:underline p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Lepas Lisensi dari Perangkat Ini</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-6 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[var(--accent)]/15 text-[var(--accent)] flex items-center justify-center mx-auto">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--text)]">Aplikasi Belum Teraktivasi</h3>
                  <p className="text-xs text-[var(--text3)] max-w-md mx-auto mt-1 leading-relaxed">
                    Untuk membuka seluruh kapabilitas ALCO Product Forge, buat Request Code v2 lalu minta License Code resmi dari Aladzan Corpora.
                  </p>
                </div>
                <div className="flex justify-center gap-3">
                  <button
                    onClick={() => setActiveTab('request')}
                    className="px-4 py-2 bg-[var(--accent)] text-black rounded-xl text-xs font-bold hover:brightness-105 transition-all"
                  >
                    Buat Request Code
                  </button>
                  <button
                    onClick={() => setActiveTab('activate')}
                    className="px-4 py-2 border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] rounded-xl text-xs font-bold hover:bg-[var(--surface3)] transition-all"
                  >
                    Sudah Punya License Code?
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Request Code v2 */}
        {activeTab === 'request' && (
          <div className="space-y-4">
            <div className="rounded-xl bg-[var(--surface2)] border border-[var(--border)] p-3.5 text-xs text-[var(--text2)] flex items-start gap-2.5">
              <Info className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[var(--text)]">Protokol Request Code v2 Resmi</p>
                <p className="text-[11px] text-[var(--text3)] mt-0.5 leading-relaxed">
                  Request Code mengikat identitas perangkat Anda secara matematis dengan aman. Kirimkan kode hasil formulir ini kepada Owner Aladzan Corpora untuk diverifikasi dan diterbitkan lisensinya.
                </p>
              </div>
            </div>

            <form onSubmit={handleGenerateRequestCode} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text3)]">Nama Pemesan *</label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 absolute left-3 top-3.5 text-[var(--text3)]" />
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Contoh: Dina Zulfa"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface2)] text-xs text-[var(--text)] outline-none focus:ring-1 focus:ring-[var(--accent)]"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text3)]">Email Pemesan *</label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 absolute left-3 top-3.5 text-[var(--text3)]" />
                    <input
                      type="email"
                      required
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="email@example.com"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface2)] text-xs text-[var(--text)] outline-none focus:ring-1 focus:ring-[var(--accent)]"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text3)]">Catatan / Paket Lisensi (Opsional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: Paket Pro Lifetime"
                  className="w-full px-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface2)] text-xs text-[var(--text)] outline-none focus:ring-1 focus:ring-[var(--accent)]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[var(--accent)] hover:brightness-105 text-black font-bold text-xs transition-all flex items-center justify-center gap-1.5"
              >
                <Key className="w-3.5 h-3.5" />
                <span>Hasilkan Request Code v2</span>
              </button>
            </form>

            {generatedRequestCode && (
              <div className="mt-4 p-4 rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent)]/5 space-y-3 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
                    ALCO Request Code v2 (Siap Dikirim)
                  </span>
                  <button
                    onClick={handleCopyRequestCode}
                    className="flex items-center gap-1 text-[11px] font-bold text-[var(--text)] px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] hover:bg-[var(--surface3)] transition-all"
                  >
                    {copiedRequest ? <Check className="w-3 h-3 text-[var(--success)]" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedRequest ? 'Tersalin!' : 'Salin Request Code'}</span>
                  </button>
                </div>
                <textarea
                  readOnly
                  rows={3}
                  value={generatedRequestCode}
                  className="w-full p-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[11px] font-mono text-[var(--text2)] resize-none"
                />
                <p className="text-[11px] text-[var(--text3)] leading-relaxed">
                  ✓ Segmen CRC16 otomatis disertakan untuk memastikan tidak ada karakter yang terpotong saat transmisi.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Aktivasi License Code */}
        {activeTab === 'activate' && (
          <div className="space-y-4">
            <div className="rounded-xl bg-[var(--surface2)] border border-[var(--border)] p-3.5 text-xs text-[var(--text2)] flex items-start gap-2.5">
              <Info className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[var(--text)]">Verifikasi Digital Ed25519 Standar ALCO</p>
                <p className="text-[11px] text-[var(--text3)] mt-0.5 leading-relaxed">
                  Tempelkan License Code (<code className="font-mono text-[var(--text2)]">ALCO-LIC-v1...</code>) yang Anda terima dari Owner Aladzan Corpora. Lisensi akan diverifikasi secara lokal dan disimpan permanen di perangkat ini.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text3)]">
                Tempelkan License Code
              </label>
              <textarea
                rows={4}
                value={licenseInput}
                onChange={(e) => {
                  setLicenseInput(e.target.value);
                  setActivationError(null);
                }}
                placeholder="ALCO-LIC-v1.eyJsaWNlbnNlVmVyc2lvbiI6IjEuMCIs..."
                className="w-full p-3 rounded-xl border border-[var(--border)] bg-[var(--surface2)] text-xs font-mono text-[var(--text)] outline-none focus:ring-1 focus:ring-[var(--accent)] resize-none"
              />
            </div>

            {activationError && (
              <div className="p-3 rounded-xl bg-[var(--error)]/10 border border-[var(--error)]/20 text-xs text-[var(--error)] flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="leading-relaxed">{activationError}</p>
              </div>
            )}

            <button
              onClick={handleActivateLicense}
              disabled={isVerifying || !licenseInput.trim()}
              className="w-full py-2.5 rounded-xl bg-[var(--accent)] hover:brightness-105 disabled:opacity-50 text-black font-bold text-xs transition-all flex items-center justify-center gap-1.5"
            >
              {isVerifying ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
              <span>{isVerifying ? 'Memverifikasi Tanda Tangan...' : 'Verifikasi & Aktifkan Lisensi'}</span>
            </button>
          </div>
        )}

      </div>
    </div>
  );
};
