import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  DEFAULT_SIGNER,
  IssuedCertificate,
  JENIS_PERMOHONAN_LABELS,
  TdpikRegistration,
  formatIndonesianDate,
} from '../types/tdpik';

export const KEPRI_EMBLEM_SRC = '/assets/aistudio/image_8d5724b3.png';

export function resolvePublicBaseUrl(customBaseUrl?: string): string {
  const custom = customBaseUrl?.trim();
  if (custom && /^https?:\/\//i.test(custom)) {
    return custom.replace(/\/+$/, '');
  }
  const rawOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://e-tdpik-dislautkan-kepri.ai.studio';
  // AI Studio dev preview URLs (ais-dev-*) require developer editor login and return HTTP 403
  // when scanned externally; rewrite to the Shared App URL (ais-pre-*).
  const publicOrigin = rawOrigin.startsWith('https://ais-dev-')
    ? rawOrigin.replace(/^https:\/\/ais-dev-/, 'https://ais-pre-')
    : rawOrigin;
  return publicOrigin.replace(/\/+$/, '');
}

export function getCertificateVerifyUrl(
  certId: string,
  customBaseUrl?: string
): string {
  const base = resolvePublicBaseUrl(customBaseUrl);
  return `${base}/?verify=${encodeURIComponent(certId)}`;
}

export async function generateQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 320,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}

async function loadImageAsDataUrl(
  src: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image load error'));
      img.src = src;
    });
    const width = img.naturalWidth || 200;
    const height = img.naturalHeight || 200;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      width,
      height,
    };
  } catch {
    return null;
  }
}

export function registrationToCertificate(
  reg: TdpikRegistration
): IssuedCertificate {
  return {
    id: reg.id,
    jenisPermohonan: reg.jenisPermohonan || 'BARU',
    nomorTdpik: reg.nomorTdpik || '500.5.3/B-01/I/2026',
    nama: reg.nama,
    noKtp: reg.noKtp,
    alamatPemilik: reg.alamatPemilik,
    telepon: reg.telepon,
    bidangUsaha: reg.bidangUsaha,
    jenisIkan: reg.jenisIkan,
    saranaUsaha: reg.saranaUsaha,
    luas: reg.luas,
    produksi: reg.produksi,
    lokasiUsaha: reg.lokasiUsaha,
    titikKoordinat: reg.titikKoordinat,
    desaKelurahan: reg.desaKelurahan,
    kecamatan: reg.kecamatan,
    kabupatenKota: reg.kabupatenKota,
    provinsi: reg.provinsi,
    izinLokasi: reg.izinLokasi || '-',
    suratRekomendasi: reg.suratRekomendasi || '-',
    fotoDataUrl: reg.fotoDataUrl,
    tanggalTerbit: reg.tanggalTerbit || formatIndonesianDate(new Date()),
    tempatTerbit: reg.tempatTerbit || DEFAULT_SIGNER.tempatTerbit,
    kepalaDinasNama: reg.kepalaDinasNama || DEFAULT_SIGNER.kepalaDinasNama,
    kepalaDinasPangkat: reg.kepalaDinasPangkat || DEFAULT_SIGNER.kepalaDinasPangkat,
    kepalaDinasNip: reg.kepalaDinasNip || DEFAULT_SIGNER.kepalaDinasNip,
    statusSertifikat: reg.status === 'DITOLAK' ? 'DICABUT' : 'AKTIF',
    drivePdfUrl: reg.drivePdfUrl,
  };
}

export async function buildCertificatePdfBlob(
  cert: IssuedCertificate,
  customBaseUrl?: string
): Promise<Blob> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;

  // Double outer border matching Sertifikat TDPIK Mazlan
  doc.setDrawColor(13, 46, 84);
  doc.setLineWidth(0.9);
  doc.rect(12, 12, pageW - 24, pageH - 24);
  doc.setLineWidth(0.35);
  doc.rect(13.8, 13.8, pageW - 27.6, pageH - 27.6);

  // Emblem Provinsi Kepulauan Riau
  const emblem = await loadImageAsDataUrl(KEPRI_EMBLEM_SRC);
  if (emblem) {
    const targetH = 23;
    const targetW = targetH * (emblem.width / emblem.height);
    doc.addImage(
      emblem.dataUrl,
      'PNG',
      pageW / 2 - targetW / 2,
      19,
      targetW,
      targetH
    );
  }

  // Header Pemerintah Provinsi Kepulauan Riau
  doc.setTextColor(13, 46, 84);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text('PEMERINTAH PROVINSI KEPULAUAN RIAU', pageW / 2, 49, {
    align: 'center',
  });
  doc.setFontSize(12);
  doc.text('DINAS KELAUTAN DAN PERIKANAN', pageW / 2, 56, {
    align: 'center',
  });

  // Document Title & Number
  doc.setTextColor(17, 24, 39);
  doc.setFontSize(11.5);
  const titleText = 'TANDA DAFTAR PEMBUDIDAYA IKAN KECIL (TDPIK)';
  doc.text(titleText, pageW / 2, 68, { align: 'center' });
  const titleWidth = doc.getTextWidth(titleText);
  doc.setDrawColor(17, 24, 39);
  doc.setLineWidth(0.35);
  doc.line(pageW / 2 - titleWidth / 2, 69.2, pageW / 2 + titleWidth / 2, 69.2);

  doc.setFontSize(11);
  doc.text(`NO : ${cert.nomorTdpik}`, pageW / 2, 75, { align: 'center' });

  // Specification Rows
  const leftX = 24;
  const subX = 31;
  const colonX = 76;
  const valX = 81;
  const maxValW = 105;
  let y = 87;
  const lineH = 6.2;

  const drawRow = (
    numOrSub: string,
    label: string,
    value: string,
    options?: { isSub?: boolean; boldValue?: boolean }
  ) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(17, 24, 39);
    if (options?.isSub) {
      doc.text(label, subX, y);
    } else {
      doc.text(numOrSub, leftX, y);
      doc.text(label, subX, y);
    }
    doc.text(':', colonX, y);

    doc.setFont('helvetica', options?.boldValue ? 'bold' : 'normal');
    const wrapped = doc.splitTextToSize(value || '-', maxValW);
    doc.text(wrapped, valX, y);
    y += Math.max(1, wrapped.length) * 5.2 + 1.1;
  };

  drawRow('1.', 'Nama', cert.nama.toUpperCase(), { boldValue: true });
  drawRow('2.', 'No. KTP', cert.noKtp);
  drawRow('3.', 'Alamat Pemilik', cert.alamatPemilik);
  drawRow('4.', 'Telepon/Hp', cert.telepon);
  drawRow('5.', 'Bidang Usaha', cert.bidangUsaha.toUpperCase());
  drawRow('', '- Jenis Ikan', cert.jenisIkan, { isSub: true });
  drawRow('', '- Sarana Usaha', cert.saranaUsaha, { isSub: true });
  drawRow('', '- Luas', cert.luas, { isSub: true, boldValue: true });
  drawRow('', '- Produksi', cert.produksi, { isSub: true });
  drawRow('6.', 'Lokasi Usaha', cert.lokasiUsaha);
  drawRow('', 'Titik Koordinat', cert.titikKoordinat, { isSub: true });
  drawRow('', 'Desa/Kelurahan', cert.desaKelurahan, { isSub: true });
  drawRow('', 'Kecamatan', cert.kecamatan, { isSub: true });
  drawRow('', 'Kabupaten/Kota', cert.kabupatenKota, { isSub: true });
  drawRow('', 'Provinsi', cert.provinsi, { isSub: true });
  drawRow('7.', 'Tanda Bukti Izin Lokasi', cert.izinLokasi || '-');
  drawRow('8.', 'Surat Rekomendasi', cert.suratRekomendasi || '-');

  // Ensure signature block sits cleanly
  const sigTopY = Math.max(y + 10, 198);

  // Pas Foto bottom-left (3x4 proportion: 30mm x 38mm)
  const photoX = 24;
  const photoY = sigTopY + 2;
  const photoW = 30;
  const photoH = 38;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.rect(photoX, photoY, photoW, photoH);
  if (cert.fotoDataUrl && cert.fotoDataUrl.startsWith('data:image/')) {
    const imgFormat = cert.fotoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
    doc.addImage(
      cert.fotoDataUrl,
      imgFormat,
      photoX + 0.5,
      photoY + 0.5,
      photoW - 1,
      photoH - 1
    );
  } else {
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('PAS FOTO', photoX + photoW / 2, photoY + photoH / 2 - 1, {
      align: 'center',
    });
    doc.text('3 x 4', photoX + photoW / 2, photoY + photoH / 2 + 4, {
      align: 'center',
    });
  }

  // Right signature block
  const signCenterX = 138;
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.8);
  doc.text(`Dicatatkan di ${cert.tempatTerbit}`, signCenterX, sigTopY, {
    align: 'center',
  });
  doc.text(`pada tanggal ${cert.tanggalTerbit}`, signCenterX, sigTopY + 5, {
    align: 'center',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.text(
    'KEPALA DINAS KELAUTAN DAN PERIKANAN',
    signCenterX,
    sigTopY + 12.5,
    { align: 'center' }
  );
  doc.text('PROVINSI KEPULAUAN RIAU', signCenterX, sigTopY + 17.5, {
    align: 'center',
  });

  // QR Code pointing directly to e-TDPIK verification document URL
  const qrUrl = getCertificateVerifyUrl(cert.id, customBaseUrl);
  const qrDataUrl = await generateQrDataUrl(qrUrl);
  const qrSize = 23;
  doc.addImage(
    qrDataUrl,
    'PNG',
    signCenterX - qrSize / 2,
    sigTopY + 21,
    qrSize,
    qrSize
  );

  const signerY = sigTopY + 49;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(cert.kepalaDinasNama, signCenterX, signerY, { align: 'center' });
  const signerNameW = doc.getTextWidth(cert.kepalaDinasNama);
  doc.setDrawColor(17, 24, 39);
  doc.setLineWidth(0.3);
  doc.line(
    signCenterX - signerNameW / 2,
    signerY + 1,
    signCenterX + signerNameW / 2,
    signerY + 1
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(cert.kepalaDinasPangkat, signCenterX, signerY + 5.2, {
    align: 'center',
  });
  doc.text(`NIP. ${cert.kepalaDinasNip}`, signCenterX, signerY + 10.2, {
    align: 'center',
  });

  // Catatan Footer
  const noteY = Math.max(signerY + 18, 265);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(17, 24, 39);
  doc.text('Catatan :', 24, noteY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  const noteText =
    'Apabila ada data dan/atau informasi dan/atau dokumen pendukung penerbitan TDPIK ini ternyata dikemudian hari terbukti tidak benar/tidak sah yang dinyatakan oleh instansi berwenang, maka TDPIK ini akan dicabut.';
  const wrappedNote = doc.splitTextToSize(noteText, pageW - 48);
  doc.text(wrappedNote, 24, noteY + 4.2);

  // Subtle status stamp if DICABUT
  if (cert.statusSertifikat === 'DICABUT') {
    doc.setTextColor(220, 38, 38);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.text('DICABUT', pageW / 2, 150, { align: 'center', angle: 25 });
  }

  return doc.output('blob');
}

export async function downloadCertificatePdf(
  cert: IssuedCertificate,
  customBaseUrl?: string
): Promise<void> {
  const blob = await buildCertificatePdfBlob(cert, customBaseUrl);
  const safeName = cert.nama.replace(/[^a-zA-Z0-9_-]/g, '_').toUpperCase();
  const safeNo = cert.nomorTdpik.replace(/[^a-zA-Z0-9_-]/g, '_');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Sertifikat_TDPIK_${safeName}_${safeNo}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportRegistrationsToCsv(
  rows: TdpikRegistration[],
  customBaseUrl?: string
): void {
  const headers = [
    'Kode Registrasi',
    'Jenis Permohonan',
    'Nomor TDPIK Lama',
    'Status Verifikasi',
    'Nomor TDPIK',
    'Tanggal Terbit',
    'Nama Pembudidaya',
    'No. KTP (NIK)',
    'Alamat Pemilik',
    'Telepon/HP',
    'Bidang Usaha',
    'Jenis Ikan',
    'Sarana Usaha',
    'Luas',
    'Produksi',
    'Lokasi Usaha',
    'Titik Koordinat',
    'Desa/Kelurahan',
    'Kecamatan',
    'Kabupaten/Kota',
    'Provinsi',
    'Tanda Bukti Izin Lokasi',
    'Surat Rekomendasi',
    'Link Dokumen QR e-TDPIK',
    'Link PDF Google Drive',
  ];

  const escapeCsv = (val: unknown) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCsv).join(','),
    ...rows.map((r) =>
      [
        r.id,
        JENIS_PERMOHONAN_LABELS[r.jenisPermohonan || 'BARU'] || 'Permohonan Baru',
        r.nomorTdpikLama || '-',
        r.status,
        r.nomorTdpik || '',
        r.tanggalTerbit || '',
        r.nama,
        `'${r.noKtp}`,
        r.alamatPemilik,
        `'${r.telepon}`,
        r.bidangUsaha,
        r.jenisIkan,
        r.saranaUsaha,
        r.luas,
        r.produksi,
        r.lokasiUsaha,
        r.titikKoordinat,
        r.desaKelurahan,
        r.kecamatan,
        r.kabupatenKota,
        r.provinsi,
        r.izinLokasi,
        r.suratRekomendasi,
        r.status === 'TERBIT' ? getCertificateVerifyUrl(r.id, customBaseUrl) : '',
        r.drivePdfUrl || '',
      ]
        .map(escapeCsv)
        .join(',')
    ),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Data_Pembudidaya_eTDPIK_Kepri_${new Date()
    .toISOString()
    .slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
