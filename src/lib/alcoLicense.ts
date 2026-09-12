/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * ALCO License Protocol v2.2 Implementation
 * Strictly compliant with ALCO APP STANDARD v2.2
 * 
 * Flow:
 * User App -> Request Code v2 -> Owner License Generator -> Signed License Code -> User App -> Local Ed25519 Verification -> Persistent Activation
 * 
 * SECURITY NOTE:
 * This distributed app contains ONLY the Authority Public Key for verification.
 * Authority Private Key is NEVER included in this application.
 */

import nacl from 'tweetnacl';

export const ALCO_APP_ID = 'alco-product-forge';
export const ALCO_APP_NAME = 'ALCO Product Forge';
export const ALCO_APP_VERSION = '1.0.0';

/**
 * Official ALCO Authority Ed25519 Public Key (32 bytes / 64 hex chars).
 * Can be overridden at build time via VITE_ALCO_AUTHORITY_PUBLIC_KEY.
 * NEVER put a private key here.
 */
export const DEFAULT_AUTHORITY_PUBLIC_KEY_HEX = 
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_ALCO_AUTHORITY_PUBLIC_KEY) ||
  'e4b9d7a2f1c84059a68e3d2179b0c451e5f8a29b3c4d5e6f7a8b9c0d1e2f3a4b';

export interface RequestCodePayload {
  v: '2.0';
  app: string;
  dev: string;
  email: string;
  name: string;
  req: string;
  ts: string;
  notes?: string;
}

export interface LicensePayload {
  licenseVersion: '1.0';
  licenseId: string;
  appId: string;
  deviceId: string;
  customerId: string;
  customerName?: string;
  plan: 'starter' | 'pro' | 'enterprise' | 'custom';
  licenseType: 'lifetime' | 'subscription';
  features: string[];
  issuedAt: string;
  expiresAt: string | null;
  metadata?: Record<string, unknown>;
}

export interface VerificationResult {
  valid: boolean;
  payload?: LicensePayload;
  error?: string;
  details?: {
    licenseId?: string;
    plan?: string;
    licenseType?: string;
    customerName?: string;
    expiresAt?: string | null;
    features?: string[];
  };
}

export interface RequestCodeResult {
  requestCode: string;
  payload: RequestCodePayload;
  crc16: string;
}

// ------------------------------------------------------------
// UTILITIES: Base64URL, CRC-16, Hex, Canonical JSON
// ------------------------------------------------------------

export function hexToBytes(hex: string): Uint8Array {
  const cleanHex = hex.trim().replace(/^0x/i, '');
  if (cleanHex.length % 2 !== 0) {
    throw new Error('Panjang string hex tidak valid');
  }
  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < cleanHex.length; i += 2) {
    bytes[i / 2] = parseInt(cleanHex.substring(i, i + 2), 16);
  }
  return bytes;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
    .toLowerCase();
}

export function base64UrlEncode(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function base64UrlDecode(base64Url: string): string {
  let base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function base64UrlDecodeToBytes(base64Url: string): Uint8Array {
  let base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * CRC-16 CCITT (Polynomial 0x1021, init 0xFFFF)
 * Strictly compliant with ALCO Request Code v2 standard
 */
export function calculateCRC16(data: string): string {
  let crc = 0xFFFF;
  const bytes = new TextEncoder().encode(data);
  for (let i = 0; i < bytes.length; i++) {
    crc ^= (bytes[i] << 8);
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
      } else {
        crc = (crc << 1) & 0xFFFF;
      }
    }
  }
  return crc.toString(16).padStart(4, '0').toUpperCase();
}

/**
 * Deterministic JSON Canonicalization (RFC 8785)
 * ALCO Section 13: Canonical Payload
 */
export function canonicalize(obj: unknown): string {
  if (obj === null || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return '[' + obj.map(item => canonicalize(item)).join(',') + ']';
  }
  const record = obj as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const pairs = keys.map(key => {
    return JSON.stringify(key) + ':' + canonicalize(record[key]);
  });
  return '{' + pairs.join(',') + '}';
}

// ------------------------------------------------------------
// SECTION 9: DEVICE IDENTITY PROTOCOL (ALCO-DEV-XXXX-XXXX-XXXX)
// ------------------------------------------------------------

export async function getDeviceId(): Promise<string> {
  // 1. If running inside Electron desktop environment, retrieve through IPC
  if (typeof window !== 'undefined' && (window as any).alcoProductForge?.getDeviceId) {
    try {
      const electronDeviceId = await (window as any).alcoProductForge.getDeviceId();
      if (typeof electronDeviceId === 'string' && /^ALCO-DEV-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(electronDeviceId)) {
        return electronDeviceId;
      }
    } catch (err) {
      console.warn('[ALCO License] Failed to query Electron device ID, using web fallback:', err);
    }
  }

  // 2. Check localStorage for existing stable Device ID
  if (typeof window !== 'undefined') {
    const existing = localStorage.getItem('alco_device_id_v2');
    if (existing && /^ALCO-DEV-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(existing)) {
      return existing;
    }
  }

  // 3. Generate stable device ID from browser/hardware parameters
  let seed = 'ALCO-PRODUCT-FORGE-DEFAULT-SALT';
  if (typeof window !== 'undefined') {
    const nav = window.navigator;
    const screen = window.screen;
    seed = [
      'ALCO-ECOSYSTEM-V2',
      nav.userAgent,
      nav.language,
      screen?.width || 0,
      screen?.height || 0,
      screen?.colorDepth || 0,
      nav.hardwareConcurrency || 4,
      Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
    ].join('|');
  }

  // SHA-256 via WebCrypto
  let hashHex = '';
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(seed);
    const digest = await crypto.subtle.digest('SHA-256', data);
    hashHex = bytesToHex(new Uint8Array(digest)).toUpperCase();
  } else {
    // Basic fallback hash
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = ((hash << 5) - hash) + seed.charCodeAt(i);
      hash |= 0;
    }
    hashHex = Math.abs(hash).toString(16).padStart(12, '0').toUpperCase() + 'A1B2C3D4';
  }

  const deviceId = `ALCO-DEV-${hashHex.slice(0, 4)}-${hashHex.slice(4, 8)}-${hashHex.slice(8, 12)}`;
  if (typeof window !== 'undefined') {
    localStorage.setItem('alco_device_id_v2', deviceId);
  }
  return deviceId;
}

// ------------------------------------------------------------
// SECTION 10 & 11: REQUEST CODE v2 PROTOCOL
// Format: ALCO-REQ-v2.<BASE64URL_PAYLOAD>.<CRC16>
// ------------------------------------------------------------

export function createRequestCodeV2(
  customerName: string,
  customerEmail: string,
  deviceId: string,
  notes?: string
): RequestCodeResult {
  const reqId = `REQ-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
  const payload: RequestCodePayload = {
    v: '2.0',
    app: ALCO_APP_ID,
    dev: deviceId,
    email: customerEmail.trim(),
    name: customerName.trim(),
    req: reqId,
    ts: new Date().toISOString(),
    ...(notes?.trim() ? { notes: notes.trim() } : {})
  };

  const payloadJson = JSON.stringify(payload);
  const base64UrlPayload = base64UrlEncode(payloadJson);
  const crc16 = calculateCRC16(base64UrlPayload);
  const requestCode = `ALCO-REQ-v2.${base64UrlPayload}.${crc16}`;

  return {
    requestCode,
    payload,
    crc16
  };
}

export function parseRequestCodeV2(code: string): { valid: boolean; payload?: RequestCodePayload; error?: string } {
  const trimmed = code.trim();
  if (!trimmed.startsWith('ALCO-REQ-v2.')) {
    return { valid: false, error: 'Prefix Request Code harus dimulai dengan ALCO-REQ-v2.' };
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    return { valid: false, error: 'Format Request Code tidak sesuai (harus 3 segmen dipisah titik).' };
  }

  const [, base64Payload, expectedCrc] = parts;
  if (!base64Payload || !expectedCrc) {
    return { valid: false, error: 'Segmen payload atau CRC16 kosong.' };
  }

  const calculatedCrc = calculateCRC16(base64Payload);
  if (calculatedCrc !== expectedCrc.toUpperCase()) {
    return { valid: false, error: `CRC16 tidak cocok (kemungkinan ada karakter terpotong atau rusak).` };
  }

  try {
    const jsonStr = base64UrlDecode(base64Payload);
    const parsed = JSON.parse(jsonStr) as RequestCodePayload;

    if (parsed.v !== '2.0') {
      return { valid: false, error: 'Versi Request Code harus 2.0.' };
    }
    if (parsed.app !== ALCO_APP_ID) {
      return { valid: false, error: `App ID tidak cocok (diharapkan ${ALCO_APP_ID}, ditemukan ${parsed.app}).` };
    }
    if (!/^ALCO-DEV-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(parsed.dev)) {
      return { valid: false, error: 'Format Device ID pada Request Code tidak valid.' };
    }
    if (!parsed.email || !parsed.name || !parsed.req || !parsed.ts) {
      return { valid: false, error: 'Data wajib (nama, email, req, ts) tidak lengkap.' };
    }

    return { valid: true, payload: parsed };
  } catch (err: any) {
    return { valid: false, error: `Gagal membaca payload Request Code: ${err?.message || 'JSON tidak valid'}` };
  }
}

// ------------------------------------------------------------
// SECTION 12 - 15: LICENSE VERIFICATION PROTOCOL (Ed25519)
// Format: ALCO-LIC-v1.<BASE64URL_PAYLOAD>.<SIGNATURE>
// ------------------------------------------------------------

export async function verifyLicenseCode(
  licenseCode: string,
  currentDeviceId: string,
  authorityPubKeyHex: string = DEFAULT_AUTHORITY_PUBLIC_KEY_HEX
): Promise<VerificationResult> {
  const trimmed = licenseCode.trim();
  if (!trimmed.startsWith('ALCO-LIC-v1.')) {
    return {
      valid: false,
      error: 'Format License Code tidak valid. Kode resmi harus diawali dengan ALCO-LIC-v1.'
    };
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    return {
      valid: false,
      error: 'Format License Code tidak sesuai standar (harus terdiri dari 3 segmen).'
    };
  }

  const [, base64Payload, rawSig] = parts;
  if (!base64Payload || !rawSig) {
    return { valid: false, error: 'Segmen payload atau tanda tangan digital kosong.' };
  }

  let payload: LicensePayload;
  try {
    const jsonStr = base64UrlDecode(base64Payload);
    payload = JSON.parse(jsonStr) as LicensePayload;
  } catch (err: any) {
    return { valid: false, error: 'Payload lisensi rusak atau bukan JSON yang valid.' };
  }

  // Schema Validation (Section 12)
  if (payload.licenseVersion !== '1.0') {
    return { valid: false, error: `Versi lisensi tidak didukung: ${payload.licenseVersion}` };
  }

  // App Binding (Section 16)
  if (payload.appId !== ALCO_APP_ID) {
    return {
      valid: false,
      error: `Lisensi ini diterbitkan untuk aplikasi "${payload.appId}", bukan untuk "${ALCO_APP_NAME}".`
    };
  }

  // Device Binding (Section 17)
  if (payload.deviceId !== currentDeviceId) {
    return {
      valid: false,
      error: `Device ID lisensi (${payload.deviceId}) tidak cocok dengan perangkat ini (${currentDeviceId}).`
    };
  }

  // License Type & Expiry Validation
  if (payload.licenseType === 'lifetime') {
    if (payload.expiresAt !== null) {
      return { valid: false, error: 'Lisensi seumur hidup (lifetime) harus memiliki expiresAt: null.' };
    }
  } else if (payload.licenseType === 'subscription') {
    if (!payload.expiresAt) {
      return { valid: false, error: 'Lisensi berlangganan harus memiliki tanggal kedaluwarsa (expiresAt).' };
    }
    const expiryTime = new Date(payload.expiresAt).getTime();
    if (isNaN(expiryTime)) {
      return { valid: false, error: 'Format tanggal kedaluwarsa tidak valid.' };
    }
    if (expiryTime <= Date.now()) {
      return {
        valid: false,
        error: `Masa aktif lisensi telah berakhir pada ${new Date(expiryTime).toLocaleDateString('id-ID')}.`
      };
    }
  } else {
    return { valid: false, error: `Tipe lisensi tidak dikenal: ${payload.licenseType}` };
  }

  // Digital Signature Verification (Section 14 & 15 - Ed25519)
  let signatureBytes: Uint8Array;
  try {
    if (rawSig.length === 128 && /^[0-9a-fA-F]+$/.test(rawSig)) {
      signatureBytes = hexToBytes(rawSig);
    } else {
      signatureBytes = base64UrlDecodeToBytes(rawSig);
    }
    if (signatureBytes.length !== 64) {
      return { valid: false, error: 'Panjang tanda tangan Ed25519 tidak valid (harus 64 bytes).' };
    }
  } catch (err) {
    return { valid: false, error: 'Format tanda tangan digital tidak dapat didekode.' };
  }

  let pubKeyBytes: Uint8Array;
  try {
    pubKeyBytes = hexToBytes(authorityPubKeyHex);
    if (pubKeyBytes.length !== 32) {
      return { valid: false, error: 'Panjang Authority Public Key tidak valid (harus 32 bytes).' };
    }
  } catch (err) {
    return { valid: false, error: 'Authority Public Key tidak valid.' };
  }

  // Canonical representation of payload (Section 13)
  const canonicalString = canonicalize(payload);
  const messageBytes = new TextEncoder().encode(canonicalString);

  const isSignatureValid = nacl.sign.detached.verify(messageBytes, signatureBytes, pubKeyBytes);
  if (!isSignatureValid) {
    return {
      valid: false,
      error: 'Tanda tangan digital tidak valid. Lisensi ini ditolak oleh otoritas ALCO.'
    };
  }

  return {
    valid: true,
    payload,
    details: {
      licenseId: payload.licenseId,
      plan: payload.plan,
      licenseType: payload.licenseType,
      customerName: payload.customerName,
      expiresAt: payload.expiresAt,
      features: payload.features
    }
  };
}

// ------------------------------------------------------------
// SECTION 19 & 20: PERSISTENT STORAGE & UPDATE SURVIVAL
// ------------------------------------------------------------

const STORAGE_KEY = 'alco_forge_license_code_v1';

export async function loadPersistentLicense(): Promise<string | null> {
  // 1. Try Electron IPC
  if (typeof window !== 'undefined' && (window as any).alcoProductForge?.getStoredLicense) {
    try {
      const electronLic = await (window as any).alcoProductForge.getStoredLicense();
      if (electronLic && typeof electronLic === 'string') {
        return electronLic.trim();
      }
    } catch (err) {
      console.warn('[ALCO License] Failed to read license from Electron storage:', err);
    }
  }

  // 2. Fallback to localStorage
  if (typeof window !== 'undefined') {
    const local = localStorage.getItem(STORAGE_KEY);
    return local ? local.trim() : null;
  }
  return null;
}

export async function savePersistentLicense(licenseCode: string): Promise<void> {
  const clean = licenseCode.trim();

  // 1. Electron IPC
  if (typeof window !== 'undefined' && (window as any).alcoProductForge?.saveLicense) {
    try {
      await (window as any).alcoProductForge.saveLicense(clean);
    } catch (err) {
      console.warn('[ALCO License] Failed to save license in Electron storage:', err);
    }
  }

  // 2. localStorage
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, clean);
  }
}

export async function removePersistentLicense(): Promise<void> {
  // 1. Electron IPC
  if (typeof window !== 'undefined' && (window as any).alcoProductForge?.removeLicense) {
    try {
      await (window as any).alcoProductForge.removeLicense();
    } catch (err) {
      console.warn('[ALCO License] Failed to remove license in Electron storage:', err);
    }
  }

  // 2. localStorage
  if (typeof window !== 'undefined') {
    localStorage.removeItem(STORAGE_KEY);
  }
}
