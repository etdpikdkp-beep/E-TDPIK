export type RegistrationStatus =
  | 'MENUNGGU_VERIFIKASI'
  | 'PERLU_PERBAIKAN'
  | 'TERBIT'
  | 'DITOLAK';

export type CertificateStatus = 'AKTIF' | 'DICABUT';

export type JenisPermohonan = 'BARU' | 'PERPANJANGAN' | 'PERUBAHAN_DATA';

export type AttachmentDocKey =
  | 'fotoKtp'
  | 'fotoUnitUsaha'
  | 'fotoSatelit'
  | 'suratPermohonan'
  | 'nib';

export type UploadedDocKey = AttachmentDocKey | 'fotoPemilik';

export interface AssembledAttachment {
  docKey: AttachmentDocKey;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'application/pdf';
  fileSize: number;
  dataUrl: string;
  blob: Blob;
}

export interface TdpikRegistration {
  id: string;
  jenisPermohonan: JenisPermohonan;
  nomorTdpikLama?: string;
  nama: string;
  noKtp: string;
  alamatPemilik: string;
  telepon: string;
  bidangUsaha: string;
  jenisIkan: string;
  saranaUsaha: string;
  luas: string;
  produksi: string;
  lokasiUsaha: string;
  titikKoordinat: string;
  desaKelurahan: string;
  kecamatan: string;
  kabupatenKota: string;
  provinsi: string;
  izinLokasi: string;
  suratRekomendasi: string;
  fotoDataUrl?: string;
  uploadedDocs?: UploadedDocKey[];
  status: RegistrationStatus;
  nomorTdpik?: string;
  tanggalTerbit?: string;
  tempatTerbit?: string;
  kepalaDinasNama?: string;
  kepalaDinasPangkat?: string;
  kepalaDinasNip?: string;
  catatanAdmin?: string;
  verifiedBy?: string;
  drivePdfFileId?: string;
  drivePdfUrl?: string;
  driveDataFileId?: string;
  sheetsSynced?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IssuedCertificate {
  id: string;
  jenisPermohonan?: JenisPermohonan;
  nomorTdpik: string;
  nama: string;
  noKtp: string;
  alamatPemilik: string;
  telepon: string;
  bidangUsaha: string;
  jenisIkan: string;
  saranaUsaha: string;
  luas: string;
  produksi: string;
  lokasiUsaha: string;
  titikKoordinat: string;
  desaKelurahan: string;
  kecamatan: string;
  kabupatenKota: string;
  provinsi: string;
  izinLokasi: string;
  suratRekomendasi: string;
  fotoDataUrl?: string;
  tanggalTerbit: string;
  tempatTerbit: string;
  kepalaDinasNama: string;
  kepalaDinasPangkat: string;
  kepalaDinasNip: string;
  statusSertifikat: CertificateStatus;
  drivePdfUrl?: string;
  issuedAt?: unknown;
}

export interface WorkspaceSettings {
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  sheetTitle?: string;
  driveRootFolderId?: string;
  driveCertFolderId?: string;
  driveDataFolderId?: string;
  driveRootFolderUrl?: string;
  nextSequenceNumber?: number;
  kepalaDinasNama?: string;
  kepalaDinasPangkat?: string;
  kepalaDinasNip?: string;
  tempatTerbit?: string;
  publicBaseUrl?: string;
  updatedAt?: unknown;
}

export const DEFAULT_SIGNER = {
  tempatTerbit: 'Tanjungpinang',
  kepalaDinasNama: 'Dr. SAID SUDRAJAD, S.Sos., M.Si',
  kepalaDinasPangkat: 'Pembina Utama Muda',
  kepalaDinasNip: '19690504 200003 1 008',
};

export const ADMIN_EMAIL = 'etdpikdkp@gmail.com';

export const BIDANG_USAHA_OPTIONS = [
  'PEMBESARAN BUDIDAYA AIR LAUT',
  'PEMBENIHAN BUDIDAYA AIR LAUT',
  'PEMBESARAN BUDIDAYA AIR PAYAU',
  'PEMBENIHAN BUDIDAYA AIR PAYAU',
  'PEMBESARAN BUDIDAYA AIR TAWAR',
  'PEMBENIHAN BUDIDAYA AIR TAWAR',
  'BUDIDAYA RUMPUT LAUT',
];

export const KABUPATEN_KOTA_KEPRI = [
  'Bintan',
  'Karimun',
  'Kepulauan Anambas',
  'Lingga',
  'Natuna',
  'Kota Batam',
  'Kota Tanjungpinang',
];

export const STATUS_LABELS: Record<RegistrationStatus, string> = {
  MENUNGGU_VERIFIKASI: 'Menunggu Verifikasi',
  PERLU_PERBAIKAN: 'Perlu Perbaikan',
  TERBIT: 'Terbit e-TDPIK',
  DITOLAK: 'Ditolak',
};

export const JENIS_PERMOHONAN_LABELS: Record<JenisPermohonan, string> = {
  BARU: 'Permohonan Baru',
  PERPANJANGAN: 'Perpanjangan',
  PERUBAHAN_DATA: 'Perubahan Data',
};

export const ATTACHMENT_LABELS: Record<AttachmentDocKey, string> = {
  fotoKtp: 'Foto KTP',
  fotoUnitUsaha: 'Foto Unit Usaha',
  fotoSatelit: 'Foto Satelit',
  suratPermohonan: 'Surat Permohonan',
  nib: 'NIB',
};

export function toRomanMonth(monthIndexZeroBased: number): string {
  const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  return romans[monthIndexZeroBased] || 'I';
}

export function formatIndonesianDate(date: Date): string {
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

export function generateDefaultTdpikNumber(seq: number, date = new Date()): string {
  const roman = toRomanMonth(date.getMonth());
  const year = date.getFullYear();
  return `500.5.3/B-${seq}/${roman}/${year}`;
}

export function generateRegistrationId(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `TDPIK-${y}${m}${d}-${rand}`;
}
