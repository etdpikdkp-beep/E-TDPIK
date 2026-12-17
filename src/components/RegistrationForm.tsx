import React, { useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  Upload,
  Send,
  Search,
  FileCheck,
  AlertCircle,
  FileText,
  Trash2,
} from 'lucide-react';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import {
  AttachmentDocKey,
  BIDANG_USAHA_OPTIONS,
  JENIS_PERMOHONAN_LABELS,
  JenisPermohonan,
  KABUPATEN_KOTA_KEPRI,
  UploadedDocKey,
  generateRegistrationId,
} from '../types/tdpik';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import { getCertificateVerifyUrl } from '../lib/certificatePdf';
import {
  PendingUploadFile,
  compressImageForForm,
  readPdfForUpload,
  saveRegistrationAttachments,
} from '../lib/attachments';

interface RegistrationFormProps {
  onLookupDocument: (docId: string) => void;
}

interface FormValues {
  jenisPermohonan: JenisPermohonan;
  nomorTdpikLama: string;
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
  fotoDataUrl: string;
}

const INITIAL_VALUES: FormValues = {
  jenisPermohonan: 'BARU',
  nomorTdpikLama: '',
  nama: '',
  noKtp: '',
  alamatPemilik: '',
  telepon: '',
  bidangUsaha: BIDANG_USAHA_OPTIONS[0],
  jenisIkan: '',
  saranaUsaha: '',
  luas: '',
  produksi: '',
  lokasiUsaha: '',
  titikKoordinat: '',
  desaKelurahan: '',
  kecamatan: '',
  kabupatenKota: 'Bintan',
  provinsi: 'Kepulauan Riau',
  izinLokasi: '-',
  suratRekomendasi: '',
  fotoDataUrl: '',
};

const JENIS_OPTIONS: { value: JenisPermohonan; label: string; desc: string }[] = [
  {
    value: 'BARU',
    label: 'Baru',
    desc: 'Pendaftaran TDPIK pertama kali',
  },
  {
    value: 'PERPANJANGAN',
    label: 'Perpanjangan',
    desc: 'Memperpanjang masa berlaku TDPIK',
  },
  {
    value: 'PERUBAHAN_DATA',
    label: 'Perubahan Data',
    desc: 'Pembaruan data usaha/pemilik',
  },
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const RegistrationForm: React.FC<RegistrationFormProps> = ({
  onLookupDocument,
}) => {
  const [form, setForm] = useState<FormValues>(INITIAL_VALUES);
  const [fotoPemilikMeta, setFotoPemilikMeta] = useState<{
    fileName: string;
    fileSize: number;
  } | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<
    Partial<Record<AttachmentDocKey, PendingUploadFile>>
  >({});
  const [processingSlot, setProcessingSlot] = useState<UploadedDocKey | null>(
    null
  );

  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    id: string;
    nama: string;
    noKtp: string;
    kabupatenKota: string;
    bidangUsaha: string;
    jenisPermohonan: JenisPermohonan;
  } | null>(null);
  const [lookupInput, setLookupInput] = useState('');

  const updateField = <K extends keyof FormValues>(
    key: K,
    value: FormValues[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleGetGps = () => {
    if (!navigator.geolocation) {
      setErrorMessage(
        'Perangkat Anda tidak mendukung pembacaan koordinat GPS.'
      );
      return;
    }
    setLocating(true);
    setErrorMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const latStr = `${lat >= 0 ? 'N' : 'S'} ${Math.abs(lat).toFixed(6)}`;
        const lngStr = `${lng >= 0 ? 'E' : 'W'} ${Math.abs(lng).toFixed(6)}`;
        updateField('titikKoordinat', `${latStr}, ${lngStr}`);
        setLocating(false);
      },
      () => {
        setErrorMessage(
          'Izin lokasi ditolak atau GPS tidak tersedia. Silakan isi titik koordinat secara manual.'
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleOwnerPhotoChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage(null);
    setProcessingSlot('fotoPemilik');
    try {
      const processed = await compressImageForForm(file, 320, 0.84);
      updateField('fotoDataUrl', processed.dataUrl);
      setFotoPemilikMeta({
        fileName: file.name,
        fileSize: processed.fileSize,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal mengolah Foto Pemilik.'
      );
    } finally {
      setProcessingSlot(null);
    }
  };

  const handleImageDocChange = async (
    docKey: 'fotoKtp' | 'fotoUnitUsaha' | 'fotoSatelit',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage(null);
    setProcessingSlot(docKey);
    try {
      const processed = await compressImageForForm(file, 1000, 0.82);
      const pending: PendingUploadFile = {
        docKey,
        fileName: file.name.slice(0, 180) || `${docKey}.jpg`,
        mimeType: 'image/jpeg',
        fileSize: processed.fileSize,
        base64Payload: processed.base64Payload,
        previewUrl: processed.dataUrl,
      };
      setPendingAttachments((prev) => ({ ...prev, [docKey]: pending }));
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal memproses file foto.'
      );
    } finally {
      setProcessingSlot(null);
    }
  };

  const handlePdfDocChange = async (
    docKey: 'suratPermohonan' | 'nib',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMessage(null);
    setProcessingSlot(docKey);
    try {
      const pending = await readPdfForUpload(file, docKey);
      setPendingAttachments((prev) => ({ ...prev, [docKey]: pending }));
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal membaca file PDF.'
      );
    } finally {
      setProcessingSlot(null);
    }
  };

  const removeUploadedSlot = (key: UploadedDocKey) => {
    if (key === 'fotoPemilik') {
      updateField('fotoDataUrl', '');
      setFotoPemilikMeta(null);
      return;
    }
    setPendingAttachments((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanKtp = form.noKtp.replace(/\D/g, '');
    if (cleanKtp.length !== 16) {
      setErrorMessage('No. KTP (NIK) harus terdiri dari tepat 16 digit angka.');
      return;
    }

    const cleanTel = form.telepon.trim();
    if (cleanTel.length < 8) {
      setErrorMessage('Nomor Telepon/HP minimal 8 karakter.');
      return;
    }

    setSubmitting(true);
    const regId = generateRegistrationId();

    const attachmentList = Object.values(pendingAttachments).filter(
      (item): item is PendingUploadFile => Boolean(item)
    );
    const uploadedDocs: UploadedDocKey[] = [];
    if (form.fotoDataUrl) uploadedDocs.push('fotoPemilik');
    for (const att of attachmentList) {
      uploadedDocs.push(att.docKey);
    }

    const payload: Record<string, unknown> = {
      id: regId,
      jenisPermohonan: form.jenisPermohonan,
      nama: form.nama.trim(),
      noKtp: cleanKtp,
      alamatPemilik: form.alamatPemilik.trim(),
      telepon: cleanTel,
      bidangUsaha: form.bidangUsaha.trim(),
      jenisIkan: form.jenisIkan.trim(),
      saranaUsaha: form.saranaUsaha.trim(),
      luas: form.luas.trim(),
      produksi: form.produksi.trim(),
      lokasiUsaha: form.lokasiUsaha.trim(),
      titikKoordinat: form.titikKoordinat.trim(),
      desaKelurahan: form.desaKelurahan.trim(),
      kecamatan: form.kecamatan.trim(),
      kabupatenKota: form.kabupatenKota.trim(),
      provinsi: form.provinsi.trim() || 'Kepulauan Riau',
      izinLokasi: form.izinLokasi.trim() || '-',
      suratRekomendasi: form.suratRekomendasi.trim() || '-',
      status: 'MENUNGGU_VERIFIKASI',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (
      form.jenisPermohonan !== 'BARU' &&
      form.nomorTdpikLama.trim().length > 0
    ) {
      payload.nomorTdpikLama = form.nomorTdpikLama.trim();
    }
    if (form.fotoDataUrl) {
      payload.fotoDataUrl = form.fotoDataUrl;
    }
    if (uploadedDocs.length > 0) {
      payload.uploadedDocs = uploadedDocs;
    }

    try {
      await setDoc(doc(db, 'registrations', regId), payload);
      if (attachmentList.length > 0) {
        await saveRegistrationAttachments(regId, attachmentList);
      }

      setSubmittedReceipt({
        id: regId,
        nama: form.nama.trim(),
        noKtp: cleanKtp,
        kabupatenKota: form.kabupatenKota.trim(),
        bidangUsaha: form.bidangUsaha.trim(),
        jenisPermohonan: form.jenisPermohonan,
      });
      setForm(INITIAL_VALUES);
      setFotoPemilikMeta(null);
      setPendingAttachments({});
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `registrations/${regId}`);
      } catch (wrapped) {
        setErrorMessage(
          'Gagal mengirim pendaftaran. Pastikan seluruh kolom wajib telah diisi dan ukuran dokumen tidak melebihi batas.'
        );
        console.error(wrapped);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = lookupInput.trim();
    if (!trimmed) return;
    onLookupDocument(trimmed);
  };

  return (
    <div className="space-y-8">
      {/* Quick Verification Lookup Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Verifikasi Dokumen & Cek Penerbitan e-TDPIK
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Masukkan kode registrasi atau pindai kode QR pada sertifikat TDPIK
              untuk membuka dokumen resmi yang telah diterbitkan.
            </p>
          </div>
          <form
            onSubmit={handleLookupSubmit}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto"
          >
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Contoh: TDPIK-20261215-XXXXX"
              className="font-mono-tabular px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF] focus:bg-white sm:w-64"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F2A4A] rounded-lg hover:bg-[#173D6B] transition-colors whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              Cek Dokumen
            </button>
          </form>
        </div>
      </section>

      {/* Submission Receipt Banner */}
      {submittedReceipt && (
        <section className="bg-emerald-50 border border-emerald-200 rounded-xl p-6">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-5">
            <div className="flex items-start gap-3.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-lg font-bold text-emerald-950">
                  Pendaftaran e-TDPIK Berhasil Dikirim
                </h3>
                <p className="text-sm text-emerald-900 mt-1">
                  Permohonan ({JENIS_PERMOHONAN_LABELS[submittedReceipt.jenisPermohonan]}) atas nama{' '}
                  <span className="font-semibold">{submittedReceipt.nama}</span>{' '}
                  ({submittedReceipt.kabupatenKota}) beserta dokumen pendukung
                  telah masuk ke antrean verifikasi Admin Dinas Kelautan dan
                  Perikanan Provinsi Kepulauan Riau.
                </p>
                <div className="mt-4 bg-white border border-emerald-200 rounded-lg px-4 py-3 inline-block">
                  <p className="text-xs text-slate-500">
                    Kode Pendaftaran / ID Dokumen QR
                  </p>
                  <p className="text-base font-bold font-mono-tabular text-slate-900 mt-0.5">
                    {submittedReceipt.id}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Tautan sertifikat setelah terbit:{' '}
                    <span className="font-mono-tabular text-slate-700">
                      {getCertificateVerifyUrl(submittedReceipt.id)}
                    </span>
                  </p>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onLookupDocument(submittedReceipt.id)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100/60 transition-colors whitespace-nowrap"
              >
                <FileCheck className="w-4 h-4" />
                Cek Status Terbit
              </button>
              <button
                type="button"
                onClick={() => setSubmittedReceipt(null)}
                className="px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap"
              >
                Daftar Permohonan Baru
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Main Open Registration Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-8"
      >
        <div className="border-b border-slate-200 pb-5">
          <h2 className="text-xl font-bold text-slate-900">
            Formulir Permohonan Tanda Daftar Pembudidaya Ikan Kecil (TDPIK)
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Lengkapi jenis permohonan, identitas pemilik, rincian usaha
            budidaya, lokasi usaha, serta unggah dokumen pendukung. Data yang
            Anda kirim akan diverifikasi petugas sebelum sertifikat e-TDPIK
            diterbitkan.
          </p>
        </div>

        {errorMessage && (
          <div className="flex items-start gap-3 bg-red-50 border border-red-200 text-red-800 rounded-lg p-4 text-sm">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Jenis Permohonan */}
        <div className="space-y-4">
          <div className="flex items-baseline justify-between border-b border-slate-100 pb-2">
            <h3 className="text-base font-bold text-slate-900">
              Jenis Permohonan TDPIK *
            </h3>
            <span className="text-xs text-slate-500">Pilih salah satu</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {JENIS_OPTIONS.map((opt) => {
              const active = form.jenisPermohonan === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateField('jenisPermohonan', opt.value)}
                  className={`text-left px-4 py-3.5 rounded-lg border transition-colors ${
                    active
                      ? 'border-[#1E40AF] bg-blue-50/70 ring-1 ring-[#1E40AF]'
                      : 'border-slate-300 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-sm font-bold ${
                        active ? 'text-[#0F2A4A]' : 'text-slate-800'
                      }`}
                    >
                      {opt.label}
                    </span>
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center ${
                        active
                          ? 'border-[#1E40AF] bg-[#1E40AF]'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {active && (
                        <span className="w-1.5 h-1.5 rounded-full bg-white" />
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          {form.jenisPermohonan !== 'BARU' && (
            <div className="max-w-md pt-1">
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                Nomor TDPIK Sebelumnya (Jika Ada)
              </label>
              <input
                type="text"
                maxLength={80}
                value={form.nomorTdpikLama}
                onChange={(e) => updateField('nomorTdpikLama', e.target.value)}
                placeholder="Contoh: 500.5.3/B-10/VII/2026"
                className="w-full font-mono-tabular px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>
          )}
        </div>

        {/* Section I: Identitas Pemilik (1-4) */}
        <div className="space-y-5 pt-2">
          <div className="flex items-baseline justify-between border-b border-slate-100 pb-2">
            <h3 className="text-base font-bold text-slate-900">
              I. Identitas Pembudidaya (Butir 1 – 4)
            </h3>
            <span className="text-xs text-slate-500">Wajib diisi lengkap</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                1. Nama Lengkap Pembudidaya *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={form.nama}
                onChange={(e) => updateField('nama', e.target.value)}
                placeholder="Contoh: MAZLAN"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                2. No. KTP (NIK 16 Digit) *
              </label>
              <input
                type="text"
                required
                inputMode="numeric"
                maxLength={16}
                value={form.noKtp}
                onChange={(e) =>
                  updateField(
                    'noKtp',
                    e.target.value.replace(/\D/g, '').slice(0, 16)
                  )
                }
                placeholder="Contoh: 1410031802950003"
                className="w-full font-mono-tabular px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                3. Alamat Pemilik *
              </label>
              <input
                type="text"
                required
                maxLength={300}
                value={form.alamatPemilik}
                onChange={(e) => updateField('alamatPemilik', e.target.value)}
                placeholder="Contoh: Keter Tengah Kel. Tembeling Tanjung"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                4. Telepon / No. HP (WhatsApp) *
              </label>
              <input
                type="tel"
                required
                maxLength={25}
                value={form.telepon}
                onChange={(e) => updateField('telepon', e.target.value)}
                placeholder="Contoh: 082163494202"
                className="w-full font-mono-tabular px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>
          </div>
        </div>

        {/* Section II: Bidang Usaha & Lokasi Usaha (Butir 5 - 8) */}
        <div className="space-y-5 pt-2">
          <div className="flex items-baseline justify-between border-b border-slate-100 pb-2">
            <h3 className="text-base font-bold text-slate-900">
              II. Bidang Usaha &amp; Lokasi (Butir 5 – 8)
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="md:col-span-2">
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                5. Bidang Usaha *
              </label>
              <select
                required
                value={form.bidangUsaha}
                onChange={(e) => updateField('bidangUsaha', e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              >
                {BIDANG_USAHA_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                - Jenis Ikan / Komoditas *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={form.jenisIkan}
                onChange={(e) => updateField('jenisIkan', e.target.value)}
                placeholder="Contoh: Kerapu Cantang"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                - Sarana Usaha *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={form.saranaUsaha}
                onChange={(e) => updateField('saranaUsaha', e.target.value)}
                placeholder="Contoh: KJA = 9 Kantong (ukuran 2,5 x 2 m²)"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                - Luas Lahan / Wadah Budidaya *
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={form.luas}
                onChange={(e) => updateField('luas', e.target.value)}
                placeholder="Contoh: 70 m²"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                - Estimasi Produksi *
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={form.produksi}
                onChange={(e) => updateField('produksi', e.target.value)}
                placeholder="Contoh: 160 Kg"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                6. Lokasi Usaha (Nama Kampung / Kawasan Perairan) *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={form.lokasiUsaha}
                onChange={(e) => updateField('lokasiUsaha', e.target.value)}
                placeholder="Contoh: Keter Tengah"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                Titik Koordinat *
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={form.titikKoordinat}
                  onChange={(e) =>
                    updateField('titikKoordinat', e.target.value)
                  }
                  placeholder="Contoh: N 1.012947, E 104.449418"
                  className="w-full font-mono-tabular px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
                />
                <button
                  type="button"
                  disabled={locating}
                  onClick={handleGetGps}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#0F2A4A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <MapPin className="w-4 h-4" />
                  {locating ? 'Mencari...' : 'GPS Saat Ini'}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                Desa / Kelurahan *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={form.desaKelurahan}
                onChange={(e) => updateField('desaKelurahan', e.target.value)}
                placeholder="Contoh: Tembeling Tanjung"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                Kecamatan *
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={form.kecamatan}
                onChange={(e) => updateField('kecamatan', e.target.value)}
                placeholder="Contoh: Teluk Bintan"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                Kabupaten / Kota *
              </label>
              <select
                required
                value={form.kabupatenKota}
                onChange={(e) => updateField('kabupatenKota', e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              >
                {KABUPATEN_KOTA_KEPRI.map((kab) => (
                  <option key={kab} value={kab}>
                    {kab}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                Provinsi *
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={form.provinsi}
                onChange={(e) => updateField('provinsi', e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                7. Tanda Bukti Izin Lokasi (Isi &quot;-&quot; jika belum ada)
              </label>
              <input
                type="text"
                maxLength={150}
                value={form.izinLokasi}
                onChange={(e) => updateField('izinLokasi', e.target.value)}
                placeholder="-"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1.5">
                8. Nomor Surat Rekomendasi (Desa/Kelurahan/Penyuluh) *
              </label>
              <input
                type="text"
                required
                maxLength={150}
                value={form.suratRekomendasi}
                onChange={(e) =>
                  updateField('suratRekomendasi', e.target.value)
                }
                placeholder="Contoh: 145/KLTT/017"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF]"
              />
            </div>
          </div>
        </div>

        {/* Section III: Dokumen Pendukung (Upload) */}
        <div className="space-y-4 pt-2">
          <div className="flex items-center gap-2.5 border-b border-slate-200 pb-3">
            <FileText className="w-5 h-5 text-[#1E40AF] shrink-0" />
            <h3 className="text-base font-bold text-slate-900 tracking-wide">
              III. DOKUMEN PENDUKUNG (UPLOAD)
            </h3>
          </div>

          <p className="text-sm text-slate-600">
            Format file: Foto harus PNG/JPG, Surat/NIB/Dokumen harus PDF.
            Maksimal 2 MB per file.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
            <UploadSlotCard
              label="Foto KTP"
              hint="PNG/JPG maks. 2 MB"
              accept=".png,.jpg,.jpeg,image/png,image/jpeg"
              busy={processingSlot === 'fotoKtp'}
              fileInfo={
                pendingAttachments.fotoKtp
                  ? {
                      fileName: pendingAttachments.fotoKtp.fileName,
                      fileSize: pendingAttachments.fotoKtp.fileSize,
                      previewUrl: pendingAttachments.fotoKtp.previewUrl,
                      isPdf: false,
                    }
                  : null
              }
              onChange={(e) => handleImageDocChange('fotoKtp', e)}
              onRemove={() => removeUploadedSlot('fotoKtp')}
            />

            <UploadSlotCard
              label="Foto Pemilik"
              hint="Pas foto untuk sertifikat"
              accept=".png,.jpg,.jpeg,image/png,image/jpeg"
              busy={processingSlot === 'fotoPemilik'}
              fileInfo={
                form.fotoDataUrl
                  ? {
                      fileName:
                        fotoPemilikMeta?.fileName || 'pas_foto_pemilik.jpg',
                      fileSize: fotoPemilikMeta?.fileSize || 0,
                      previewUrl: form.fotoDataUrl,
                      isPdf: false,
                    }
                  : null
              }
              onChange={handleOwnerPhotoChange}
              onRemove={() => removeUploadedSlot('fotoPemilik')}
            />

            <UploadSlotCard
              label="Foto Unit Usaha"
              hint="PNG/JPG maks. 2 MB"
              accept=".png,.jpg,.jpeg,image/png,image/jpeg"
              busy={processingSlot === 'fotoUnitUsaha'}
              fileInfo={
                pendingAttachments.fotoUnitUsaha
                  ? {
                      fileName: pendingAttachments.fotoUnitUsaha.fileName,
                      fileSize: pendingAttachments.fotoUnitUsaha.fileSize,
                      previewUrl: pendingAttachments.fotoUnitUsaha.previewUrl,
                      isPdf: false,
                    }
                  : null
              }
              onChange={(e) => handleImageDocChange('fotoUnitUsaha', e)}
              onRemove={() => removeUploadedSlot('fotoUnitUsaha')}
            />

            <UploadSlotCard
              label="Foto Satelit"
              hint="Tangkapan lokasi usaha"
              accept=".png,.jpg,.jpeg,image/png,image/jpeg"
              busy={processingSlot === 'fotoSatelit'}
              fileInfo={
                pendingAttachments.fotoSatelit
                  ? {
                      fileName: pendingAttachments.fotoSatelit.fileName,
                      fileSize: pendingAttachments.fotoSatelit.fileSize,
                      previewUrl: pendingAttachments.fotoSatelit.previewUrl,
                      isPdf: false,
                    }
                  : null
              }
              onChange={(e) => handleImageDocChange('fotoSatelit', e)}
              onRemove={() => removeUploadedSlot('fotoSatelit')}
            />

            <UploadSlotCard
              label="Surat Permohonan"
              hint="PDF maks. 2 MB"
              accept=".pdf,application/pdf"
              busy={processingSlot === 'suratPermohonan'}
              fileInfo={
                pendingAttachments.suratPermohonan
                  ? {
                      fileName: pendingAttachments.suratPermohonan.fileName,
                      fileSize: pendingAttachments.suratPermohonan.fileSize,
                      isPdf: true,
                    }
                  : null
              }
              onChange={(e) => handlePdfDocChange('suratPermohonan', e)}
              onRemove={() => removeUploadedSlot('suratPermohonan')}
            />

            <UploadSlotCard
              label="NIB"
              hint="PDF maks. 2 MB"
              accept=".pdf,application/pdf"
              busy={processingSlot === 'nib'}
              fileInfo={
                pendingAttachments.nib
                  ? {
                      fileName: pendingAttachments.nib.fileName,
                      fileSize: pendingAttachments.nib.fileSize,
                      isPdf: true,
                    }
                  : null
              }
              onChange={(e) => handlePdfDocChange('nib', e)}
              onRemove={() => removeUploadedSlot('nib')}
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <p className="text-xs text-slate-500 max-w-xl">
            Dengan mengirim formulir ini, pemohon menyatakan bahwa seluruh data
            dan dokumen yang diisikan adalah benar dan siap diverifikasi oleh
            Dinas Kelautan dan Perikanan Provinsi Kepulauan Riau.
          </p>
          <button
            type="submit"
            disabled={submitting || processingSlot !== null}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#0F2A4A] rounded-lg hover:bg-[#173D6B] transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <Send className="w-4 h-4" />
            {submitting
              ? 'Mengirim Data & Dokumen...'
              : 'Kirim Pendaftaran e-TDPIK'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface UploadSlotCardProps {
  label: string;
  hint: string;
  accept: string;
  busy: boolean;
  fileInfo: {
    fileName: string;
    fileSize: number;
    previewUrl?: string;
    isPdf: boolean;
  } | null;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemove: () => void;
}

function UploadSlotCard({
  label,
  hint,
  accept,
  busy,
  fileInfo,
  onChange,
  onRemove,
}: UploadSlotCardProps) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-semibold text-slate-800">
        {label}
      </label>

      {!fileInfo ? (
        <label className="flex items-center gap-3.5 px-4 py-3.5 rounded-lg border border-dashed border-slate-300 bg-white hover:border-[#1E40AF] hover:bg-slate-50/70 cursor-pointer transition-colors">
          <Upload className="w-5 h-5 text-slate-400 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#0F2A4A]">
              {busy ? 'Memproses file...' : 'Pilih File'}
            </p>
            <p className="text-xs text-slate-500">{hint}</p>
          </div>
          <input
            type="file"
            accept={accept}
            disabled={busy}
            onChange={onChange}
            className="sr-only"
          />
        </label>
      ) : (
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50/50">
          <div className="flex items-center gap-3 min-w-0">
            {fileInfo.isPdf ? (
              <div className="w-10 h-10 rounded-md bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5 text-red-700" />
              </div>
            ) : (
              <img
                src={fileInfo.previewUrl}
                alt={label}
                className="w-10 h-10 rounded-md object-cover border border-slate-300 shrink-0 bg-white"
              />
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {fileInfo.fileName}
              </p>
              <p className="text-[11px] font-mono-tabular text-emerald-800">
                {fileInfo.fileSize > 0
                  ? `${formatFileSize(fileInfo.fileSize)} · Siap diunggah`
                  : 'Siap diunggah'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <label className="px-2.5 py-1 text-xs font-semibold text-[#0F2A4A] bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer">
              Ganti
              <input
                type="file"
                accept={accept}
                disabled={busy}
                onChange={onChange}
                className="sr-only"
              />
            </label>
            <button
              type="button"
              onClick={onRemove}
              title="Hapus file"
              className="p-1.5 text-slate-500 hover:text-red-700 rounded-md hover:bg-red-50 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
