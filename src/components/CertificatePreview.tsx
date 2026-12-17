import React, { useEffect, useState } from 'react';
import { Download, Printer, ExternalLink } from 'lucide-react';
import { IssuedCertificate } from '../types/tdpik';
import {
  KEPRI_EMBLEM_SRC,
  downloadCertificatePdf,
  generateQrDataUrl,
  getCertificateVerifyUrl,
} from '../lib/certificatePdf';

interface CertificatePreviewProps {
  certificate: IssuedCertificate;
  showActions?: boolean;
  publicBaseUrl?: string;
}

export const CertificatePreview: React.FC<CertificatePreviewProps> = ({
  certificate,
  showActions = true,
  publicBaseUrl,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [downloading, setDownloading] = useState(false);
  const [emblemError, setEmblemError] = useState(false);

  const verifyUrl = getCertificateVerifyUrl(certificate.id, publicBaseUrl);

  useEffect(() => {
    let active = true;
    generateQrDataUrl(verifyUrl).then((url) => {
      if (active) setQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [verifyUrl]);

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await downloadCertificatePdf(certificate, publicBaseUrl);
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      {showActions && (
        <div className="no-print bg-white border border-slate-200 rounded-xl px-5 py-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-slate-600">
              <span className="font-semibold text-slate-900">
                Pratinjau Dokumen Resmi e-TDPIK
              </span>
              <span className="mx-2 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-tabular text-xs text-slate-500">
                {certificate.nomorTdpik}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {certificate.drivePdfUrl && (
                <a
                  href={certificate.drivePdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Buka di Google Drive
                </a>
              )}
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak Sertifikat
              </button>
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F2A4A] rounded-lg hover:bg-[#173D6B] transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                {downloading ? 'Menyiapkan PDF...' : 'Unduh PDF'}
              </button>
            </div>
          </div>
          <div className="text-xs text-slate-500 border-t border-slate-100 pt-2 flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-600">Tautan Barcode QR:</span>
            <a
              href={verifyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono-tabular text-[#1E40AF] hover:underline break-all"
            >
              {verifyUrl}
            </a>
          </div>
        </div>
      )}

      {/* A4 Official Document Replica matching Sertifikat_TDPIK_MAZLAN */}
      <div className="print-only-container bg-white border border-slate-200 rounded-xl shadow-sm p-4 sm:p-6 overflow-x-auto">
        <div
          className="relative mx-auto bg-white text-[#111827] w-full max-w-[794px] border-[3px] border-[#0D2E54] p-[4px]"
          style={{ fontFamily: "'Public Sans', Arial, sans-serif" }}
        >
          <div className="border border-[#0D2E54] px-6 py-7 sm:px-12 sm:py-10 relative">
            {certificate.statusSertifikat === 'DICABUT' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
                <span className="text-5xl font-extrabold tracking-widest text-red-600/20 border-4 border-red-600/20 px-6 py-2 -rotate-12">
                  DICABUT
                </span>
              </div>
            )}

            {/* Top Emblem & Header */}
            <div className="flex flex-col items-center text-center mb-6">
              {!emblemError ? (
                <img
                  src={KEPRI_EMBLEM_SRC}
                  alt="Lambang Provinsi Kepulauan Riau"
                  referrerPolicy="no-referrer"
                  onError={() => setEmblemError(true)}
                  className="w-16 h-16 object-contain mb-3"
                />
              ) : (
                <div className="w-16 h-16 rounded-lg bg-[#0D2E54] text-amber-300 flex items-center justify-center font-bold text-sm mb-3">
                  KEPRI
                </div>
              )}
              <h2 className="text-[17px] sm:text-[19px] font-bold tracking-wide text-[#0D2E54] leading-snug">
                PEMERINTAH PROVINSI KEPULAUAN RIAU
              </h2>
              <p className="text-[15px] sm:text-[16px] font-bold tracking-wide text-[#0D2E54] mt-0.5">
                DINAS KELAUTAN DAN PERIKANAN
              </p>

              <div className="mt-5">
                <p className="text-[14px] sm:text-[15px] font-bold underline underline-offset-4 text-[#111827]">
                  TANDA DAFTAR PEMBUDIDAYA IKAN KECIL (TDPIK)
                </p>
                <p className="text-[13px] sm:text-[14px] font-bold text-[#111827] mt-1 font-mono-tabular">
                  NO : {certificate.nomorTdpik}
                </p>
              </div>
            </div>

            {/* Numbered Data Table */}
            <div className="text-[13px] sm:text-[13.5px] leading-[1.65] space-y-0.5">
              <CertRow num="1." label="Nama" value={certificate.nama.toUpperCase()} bold />
              <CertRow num="2." label="No. KTP" value={certificate.noKtp} mono />
              <CertRow num="3." label="Alamat Pemilik" value={certificate.alamatPemilik} />
              <CertRow num="4." label="Telepon/Hp" value={certificate.telepon} mono />
              <CertRow
                num="5."
                label="Bidang Usaha"
                value={certificate.bidangUsaha.toUpperCase()}
              />
              <CertRow label="- Jenis Ikan" value={certificate.jenisIkan} isSub />
              <CertRow label="- Sarana Usaha" value={certificate.saranaUsaha} isSub />
              <CertRow label="- Luas" value={certificate.luas} isSub bold />
              <CertRow label="- Produksi" value={certificate.produksi} isSub />
              <CertRow num="6." label="Lokasi Usaha" value={certificate.lokasiUsaha} />
              <CertRow
                label="Titik Koordinat"
                value={certificate.titikKoordinat}
                isSub
                mono
              />
              <CertRow label="Desa/Kelurahan" value={certificate.desaKelurahan} isSub />
              <CertRow label="Kecamatan" value={certificate.kecamatan} isSub />
              <CertRow label="Kabupaten/Kota" value={certificate.kabupatenKota} isSub />
              <CertRow label="Provinsi" value={certificate.provinsi} isSub />
              <CertRow
                num="7."
                label="Tanda Bukti Izin Lokasi"
                value={certificate.izinLokasi || '-'}
              />
              <CertRow
                num="8."
                label="Surat Rekomendasi"
                value={certificate.suratRekomendasi || '-'}
              />
            </div>

            {/* Bottom Section: Photo (left) + Signature & QR Code (right) */}
            <div className="mt-10 flex flex-col sm:flex-row items-start sm:items-end justify-between gap-8">
              <div className="w-[116px] h-[150px] border border-slate-400 bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                {certificate.fotoDataUrl ? (
                  <img
                    src={certificate.fotoDataUrl}
                    alt={`Pas Foto ${certificate.nama}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400 text-center px-2">
                    Pas Foto 3x4
                  </span>
                )}
              </div>

              <div className="text-center sm:min-w-[300px] self-center sm:self-end text-[13px] leading-snug">
                <p>Dicatatkan di {certificate.tempatTerbit}</p>
                <p>pada tanggal {certificate.tanggalTerbit}</p>
                <p className="font-bold mt-2.5">
                  KEPALA DINAS KELAUTAN DAN PERIKANAN
                </p>
                <p className="font-bold">PROVINSI KEPULAUAN RIAU</p>

                <div className="my-3 flex flex-col items-center">
                  {qrDataUrl ? (
                    <a
                      href={verifyUrl}
                      title="Pindai atau klik untuk membuka dokumen verifikasi e-TDPIK"
                      className="inline-block p-1 bg-white border border-slate-200"
                    >
                      <img
                        src={qrDataUrl}
                        alt={`QR Verifikasi ${certificate.nomorTdpik}`}
                        className="w-[92px] h-[92px]"
                      />
                    </a>
                  ) : (
                    <div className="w-[92px] h-[92px] bg-slate-100 animate-pulse" />
                  )}
                </div>

                <p className="font-bold underline underline-offset-2">
                  {certificate.kepalaDinasNama}
                </p>
                <p>{certificate.kepalaDinasPangkat}</p>
                <p className="font-mono-tabular">NIP. {certificate.kepalaDinasNip}</p>
              </div>
            </div>

            {/* Footer Note */}
            <div className="mt-9 pt-3 text-[11px] leading-relaxed text-slate-800">
              <p className="font-bold">Catatan :</p>
              <p>
                Apabila ada data dan/atau informasi dan/atau dokumen pendukung
                penerbitan TDPIK ini ternyata dikemudian hari terbukti tidak
                benar/tidak sah yang dinyatakan oleh instansi berwenang, maka
                TDPIK ini akan dicabut.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

function CertRow({
  num = '',
  label,
  value,
  isSub = false,
  bold = false,
  mono = false,
}: {
  num?: string;
  label: string;
  value: string;
  isSub?: boolean;
  bold?: boolean;
  mono?: boolean;
}) {
  return (
    <div className="grid grid-cols-[24px_175px_14px_1fr] sm:grid-cols-[26px_200px_16px_1fr] items-baseline">
      <span className="text-slate-800">{isSub ? '' : num}</span>
      <span className="text-slate-900">{label}</span>
      <span>:</span>
      <span
        className={`${bold ? 'font-bold' : 'font-normal'} ${
          mono ? 'font-mono-tabular' : ''
        } break-words`}
      >
        {value || '-'}
      </span>
    </div>
  );
}
