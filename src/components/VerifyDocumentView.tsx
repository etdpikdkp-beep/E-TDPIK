import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { IssuedCertificate } from '../types/tdpik';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import { CertificatePreview } from './CertificatePreview';

interface VerifyDocumentViewProps {
  certId: string;
  onBackToForm: () => void;
  onSearchAnother: (newId: string) => void;
}

export const VerifyDocumentView: React.FC<VerifyDocumentViewProps> = ({
  certId,
  onBackToForm,
  onSearchAnother,
}) => {
  const [loading, setLoading] = useState(true);
  const [certificate, setCertificate] = useState<IssuedCertificate | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState(certId);

  useEffect(() => {
    setSearchInput(certId);
    let active = true;

    async function fetchCert() {
      setLoading(true);
      setErrorMsg(null);
      setCertificate(null);
      const cleanId = certId.trim();
      if (!cleanId || !/^[a-zA-Z0-9_-]{3,128}$/.test(cleanId)) {
        if (active) {
          setErrorMsg('Format kode dokumen e-TDPIK tidak valid.');
          setLoading(false);
        }
        return;
      }

      const path = `issued_certificates/${cleanId}`;
      try {
        const snap = await getDoc(doc(db, 'issued_certificates', cleanId));
        if (!active) return;
        if (snap.exists()) {
          setCertificate(snap.data() as IssuedCertificate);
        } else {
          setCertificate(null);
        }
      } catch (err) {
        if (!active) return;
        try {
          handleFirestoreError(err, OperationType.GET, path);
        } catch {
          setErrorMsg('Gagal memeriksa keaslian dokumen dari server.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchCert();
    return () => {
      active = false;
    };
  }, [certId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchInput.trim()) {
      onSearchAnother(searchInput.trim());
    }
  };

  return (
    <div className="space-y-6">
      {/* Navigation & Search Strip */}
      <div className="no-print flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        <button
          type="button"
          onClick={onBackToForm}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#0F2A4A] hover:underline whitespace-nowrap w-fit"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Formulir Pendaftaran
        </button>

        <form onSubmit={handleSubmit} className="flex items-center gap-2 w-full md:w-auto">
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Masukkan Kode Dokumen e-TDPIK"
            className="font-mono-tabular px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF] w-full md:w-64"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#0F2A4A] rounded-lg hover:bg-[#173D6B] transition-colors whitespace-nowrap"
          >
            <Search className="w-4 h-4" />
            Periksa
          </button>
        </form>
      </div>

      {loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <div className="w-8 h-8 border-2 border-[#0F2A4A] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-600">
            Memeriksa keaslian dokumen e-TDPIK pada pangkalan data resmi...
          </p>
        </div>
      )}

      {!loading && errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-6 flex items-start gap-3 text-red-900">
          <XCircle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-base font-bold">Pemeriksaan Dokumen Gagal</h3>
            <p className="text-sm mt-1">{errorMsg}</p>
          </div>
        </div>
      )}

      {!loading && !errorMsg && !certificate && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-8 text-center max-w-2xl mx-auto">
          <Clock className="w-10 h-10 text-amber-600 mx-auto mb-3" />
          <h3 className="text-lg font-bold text-amber-950">
            Dokumen e-TDPIK Belum Terbit atau Tidak Ditemukan
          </h3>
          <p className="text-sm text-amber-900 mt-2 leading-relaxed">
            Kode dokumen{' '}
            <span className="font-mono-tabular font-semibold">{certId}</span>{' '}
            belum berstatus terbit resmi. Jika Anda baru saja mengirim formulir
            pendaftaran, mohon tunggu proses verifikasi oleh Admin Dinas
            Kelautan dan Perikanan Provinsi Kepulauan Riau.
          </p>
        </div>
      )}

      {!loading && certificate && (
        <>
          <div
            className={`no-print rounded-xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              certificate.statusSertifikat === 'AKTIF'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-red-50 border-red-200 text-red-950'
            }`}
          >
            <div className="flex items-start gap-3">
              {certificate.statusSertifikat === 'AKTIF' ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-6 h-6 text-red-700 shrink-0 mt-0.5" />
              )}
              <div>
                <h2 className="text-base font-bold">
                  {certificate.statusSertifikat === 'AKTIF'
                    ? 'DOKUMEN e-TDPIK TERDAFTAR & SAH'
                    : 'DOKUMEN e-TDPIK TELAH DICABUT'}
                </h2>
                <p className="text-sm mt-0.5">
                  Nomor:{' '}
                  <span className="font-mono-tabular font-semibold">
                    {certificate.nomorTdpik}
                  </span>{' '}
                  · Pemilik:{' '}
                  <span className="font-semibold">{certificate.nama}</span> ·{' '}
                  {certificate.kabupatenKota}
                </p>
              </div>
            </div>
            <span className="text-xs font-mono-tabular text-slate-600">
              ID QR: {certificate.id}
            </span>
          </div>

          <CertificatePreview certificate={certificate} showActions />
        </>
      )}
    </div>
  );
};
