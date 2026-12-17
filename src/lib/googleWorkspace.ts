import {
  ATTACHMENT_LABELS,
  AssembledAttachment,
  JENIS_PERMOHONAN_LABELS,
  TdpikRegistration,
  WorkspaceSettings,
} from '../types/tdpik';
import { getCertificateVerifyUrl } from './certificatePdf';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const SHEETS_API = 'https://sheets.googleapis.com/v4';

const ROOT_FOLDER_NAME = 'e-TDPIK Dislautkan Kepri';
const CERT_FOLDER_NAME = 'Sertifikat e-TDPIK (PDF)';
const DATA_FOLDER_NAME = 'Arsip Data Pembudidaya';
const DEFAULT_SHEET_FILE_NAME = 'Database Pendaftar e-TDPIK Dislautkan Kepri';

export class WorkspaceAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

async function fetchGoogleApi(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    throw new WorkspaceAuthError(
      'Sesi izin Google Workspace telah kedaluwarsa. Silakan masuk ulang dengan Google.'
    );
  }
  return res;
}

async function findOrCreateFolder(
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<{ id: string; webViewLink?: string }> {
  const qParts = [
    `mimeType='application/vnd.google-apps.folder'`,
    `name='${folderName.replace(/'/g, "\\'")}'`,
    `trashed=false`,
  ];
  if (parentId) {
    qParts.push(`'${parentId}' in parents`);
  }
  const searchUrl = `${DRIVE_API}/files?q=${encodeURIComponent(
    qParts.join(' and ')
  )}&fields=files(id,name,webViewLink)&pageSize=5`;

  const searchRes = await fetchGoogleApi(searchUrl, accessToken);
  if (searchRes.ok) {
    const data = await searchRes.json();
    if (data.files && data.files.length > 0) {
      return {
        id: data.files[0].id,
        webViewLink: data.files[0].webViewLink,
      };
    }
  }

  const createRes = await fetchGoogleApi(
    `${DRIVE_API}/files?fields=id,webViewLink`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    }
  );
  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Gagal membuat folder Google Drive "${folderName}": ${errText}`);
  }
  const created = await createRes.json();
  return {
    id: created.id,
    webViewLink:
      created.webViewLink ||
      `https://drive.google.com/drive/folders/${created.id}`,
  };
}

async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  firstSheetTitle: string;
  firstSheetId: number;
}> {
  const res = await fetchGoogleApi(
    `${SHEETS_API}/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,sheets(properties(sheetId,title))`,
    accessToken
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal membaca metadata Google Spreadsheet: ${errText}`);
  }
  const data = await res.json();
  const firstSheet = data.sheets?.[0]?.properties;
  if (!firstSheet?.title) {
    throw new Error('Spreadsheet tidak memiliki tab lembaran yang valid.');
  }
  return {
    spreadsheetId: data.spreadsheetId,
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    firstSheetTitle: firstSheet.title,
    firstSheetId: firstSheet.sheetId ?? 0,
  };
}

async function findExistingSpreadsheetInFolder(
  accessToken: string,
  parentFolderId: string
): Promise<string | null> {
  const q = `mimeType='application/vnd.google-apps.spreadsheet' and '${parentFolderId}' in parents and trashed=false`;
  const res = await fetchGoogleApi(
    `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`,
    accessToken
  );
  if (!res.ok) return null;
  const data = await res.json();
  return data.files?.[0]?.id || null;
}

export async function setupKepriWorkspaceResources(
  accessToken: string,
  currentSettings?: WorkspaceSettings,
  customSpreadsheetId?: string
): Promise<WorkspaceSettings> {
  const rootFolder = await findOrCreateFolder(accessToken, ROOT_FOLDER_NAME);
  const certFolder = await findOrCreateFolder(
    accessToken,
    CERT_FOLDER_NAME,
    rootFolder.id
  );
  const dataFolder = await findOrCreateFolder(
    accessToken,
    DATA_FOLDER_NAME,
    rootFolder.id
  );

  let targetSheetId =
    customSpreadsheetId?.trim() || currentSettings?.spreadsheetId?.trim();

  if (!targetSheetId) {
    const existingId = await findExistingSpreadsheetInFolder(
      accessToken,
      rootFolder.id
    );
    if (existingId) {
      targetSheetId = existingId;
    }
  }

  let meta: {
    spreadsheetId: string;
    spreadsheetUrl: string;
    firstSheetTitle: string;
    firstSheetId: number;
  };

  if (targetSheetId) {
    meta = await getSpreadsheetMetadata(accessToken, targetSheetId);
  } else {
    const createSheetRes = await fetchGoogleApi(
      `${SHEETS_API}/spreadsheets`,
      accessToken,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          properties: {
            title: DEFAULT_SHEET_FILE_NAME,
            locale: 'id_ID',
          },
          sheets: [
            {
              properties: {
                title: 'Data Pembudidaya TDPIK',
                gridProperties: { frozenRowCount: 1 },
              },
            },
          ],
        }),
      }
    );
    if (!createSheetRes.ok) {
      const errText = await createSheetRes.text();
      throw new Error(`Gagal membuat Google Spreadsheet baru: ${errText}`);
    }
    const created = await createSheetRes.json();
    await fetchGoogleApi(
      `${DRIVE_API}/files/${created.spreadsheetId}?addParents=${encodeURIComponent(
        rootFolder.id
      )}&fields=id`,
      accessToken,
      { method: 'PATCH' }
    );
    meta = await getSpreadsheetMetadata(accessToken, created.spreadsheetId);
  }

  return {
    ...currentSettings,
    spreadsheetId: meta.spreadsheetId,
    spreadsheetUrl: meta.spreadsheetUrl,
    sheetTitle: meta.firstSheetTitle,
    driveRootFolderId: rootFolder.id,
    driveCertFolderId: certFolder.id,
    driveDataFolderId: dataFolder.id,
    driveRootFolderUrl:
      rootFolder.webViewLink ||
      `https://drive.google.com/drive/folders/${rootFolder.id}`,
  };
}

export async function syncRegistrationsToSheet(
  accessToken: string,
  spreadsheetId: string,
  registrations: TdpikRegistration[],
  publicBaseUrl?: string
): Promise<{ updatedRows: number; spreadsheetUrl: string; sheetTitle: string }> {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const sheetTitle = meta.firstSheetTitle;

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
    'Dokumen Diunggah',
    'Link Dokumen QR e-TDPIK',
    'Link PDF Google Drive',
    'Catatan Admin',
  ];

  const dataRows = registrations.map((r) => [
    r.id,
    JENIS_PERMOHONAN_LABELS[r.jenisPermohonan || 'BARU'] || 'Permohonan Baru',
    r.nomorTdpikLama || '-',
    r.status,
    r.nomorTdpik || '-',
    r.tanggalTerbit || '-',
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
    r.izinLokasi || '-',
    r.suratRekomendasi || '-',
    (r.uploadedDocs || []).join(', ') || '-',
    r.status === 'TERBIT' ? getCertificateVerifyUrl(r.id, publicBaseUrl) : '-',
    r.drivePdfUrl || '-',
    r.catatanAdmin || '-',
  ]);

  const values = [headers, ...dataRows];
  const escapedTab = `'${sheetTitle.replace(/'/g, "''")}'`;

  await fetchGoogleApi(
    `${SHEETS_API}/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`${escapedTab}!A:AA`)}:clear`,
    accessToken,
    { method: 'POST' }
  );

  const range = `${escapedTab}!A1:AA${values.length}`;
  const updateRes = await fetchGoogleApi(
    `${SHEETS_API}/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values,
      }),
    }
  );

  if (!updateRes.ok) {
    const errText = await updateRes.text();
    throw new Error(`Gagal menulis data ke Google Sheets: ${errText}`);
  }

  await fetchGoogleApi(
    `${SHEETS_API}/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          {
            repeatCell: {
              range: {
                sheetId: meta.firstSheetId,
                startRowIndex: 0,
                endRowIndex: 1,
                startColumnIndex: 0,
                endColumnIndex: headers.length,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.059, green: 0.165, blue: 0.29 },
                  textFormat: {
                    foregroundColor: { red: 1, green: 1, blue: 1 },
                    bold: true,
                  },
                },
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)',
            },
          },
          {
            updateSheetProperties: {
              properties: {
                sheetId: meta.firstSheetId,
                gridProperties: { frozenRowCount: 1 },
              },
              fields: 'gridProperties.frozenRowCount',
            },
          },
        ],
      }),
    }
  );

  return {
    updatedRows: registrations.length,
    spreadsheetUrl: meta.spreadsheetUrl,
    sheetTitle,
  };
}

async function uploadMultipartToDrive(
  accessToken: string,
  metadata: { name: string; mimeType: string; parents?: string[] },
  contentBlob: Blob,
  existingFileId?: string
): Promise<{ id: string; webViewLink: string }> {
  const boundary = 'etdpik_boundary_' + Math.random().toString(36).slice(2);
  const metaPart = JSON.stringify(
    existingFileId ? { name: metadata.name } : metadata
  );

  const headerPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metaPart}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${metadata.mimeType}\r\n\r\n`;
  const footerPart = `\r\n--${boundary}--`;

  const bodyBlob = new Blob([headerPart, contentBlob, footerPart], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const url = existingFileId
    ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(
        existingFileId
      )}?uploadType=multipart&fields=id,webViewLink`
    : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,webViewLink`;

  const res = await fetchGoogleApi(url, accessToken, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: bodyBlob,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal mengunggah file "${metadata.name}" ke Google Drive: ${errText}`);
  }

  const data = await res.json();
  return {
    id: data.id,
    webViewLink:
      data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
  };
}

export async function uploadCertificateAndDataToDrive(
  accessToken: string,
  settings: WorkspaceSettings,
  registration: TdpikRegistration,
  pdfBlob: Blob,
  attachments: AssembledAttachment[] = [],
  publicBaseUrl?: string
): Promise<{ pdfFileId: string; pdfUrl: string; dataFileId: string }> {
  const safeName = registration.nama
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .toUpperCase();
  const safeNo = (registration.nomorTdpik || registration.id).replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );

  const pdfResult = await uploadMultipartToDrive(
    accessToken,
    {
      name: `Sertifikat_TDPIK_${safeName}_${safeNo}.pdf`,
      mimeType: 'application/pdf',
      parents: settings.driveCertFolderId ? [settings.driveCertFolderId] : undefined,
    },
    pdfBlob,
    registration.drivePdfFileId
  );

  const dossier = {
    kodeRegistrasi: registration.id,
    jenisPermohonan: registration.jenisPermohonan || 'BARU',
    nomorTdpikLama: registration.nomorTdpikLama || '',
    nomorTdpik: registration.nomorTdpik || '',
    tanggalTerbit: registration.tanggalTerbit || '',
    status: registration.status,
    namaPembudidaya: registration.nama,
    noKtp: registration.noKtp,
    alamatPemilik: registration.alamatPemilik,
    telepon: registration.telepon,
    bidangUsaha: registration.bidangUsaha,
    jenisIkan: registration.jenisIkan,
    saranaUsaha: registration.saranaUsaha,
    luas: registration.luas,
    produksi: registration.produksi,
    lokasiUsaha: registration.lokasiUsaha,
    titikKoordinat: registration.titikKoordinat,
    desaKelurahan: registration.desaKelurahan,
    kecamatan: registration.kecamatan,
    kabupatenKota: registration.kabupatenKota,
    provinsi: registration.provinsi,
    izinLokasi: registration.izinLokasi,
    suratRekomendasi: registration.suratRekomendasi,
    dokumenDiunggah: registration.uploadedDocs || [],
    linkVerifikasiQr: getCertificateVerifyUrl(
      registration.id,
      publicBaseUrl || settings.publicBaseUrl
    ),
    linkSertifikatPdfDrive: pdfResult.webViewLink,
    diarsipkanPada: new Date().toISOString(),
  };

  const jsonBlob = new Blob([JSON.stringify(dossier, null, 2)], {
    type: 'application/json',
  });

  const dataResult = await uploadMultipartToDrive(
    accessToken,
    {
      name: `Data_Pembudidaya_${safeName}_${registration.noKtp}.json`,
      mimeType: 'application/json',
      parents: settings.driveDataFolderId ? [settings.driveDataFolderId] : undefined,
    },
    jsonBlob,
    registration.driveDataFileId
  );

  // Upload all supporting applicant documents (KTP, Unit Usaha, Satelit, Surat Permohonan, NIB)
  if (attachments.length > 0 && settings.driveDataFolderId) {
    for (const att of attachments) {
      const labelPrefix = ATTACHMENT_LABELS[att.docKey].replace(/\s+/g, '_');
      const ext = att.mimeType === 'application/pdf' ? 'pdf' : 'jpg';
      await uploadMultipartToDrive(
        accessToken,
        {
          name: `${labelPrefix}_${safeName}_${registration.noKtp}.${ext}`,
          mimeType: att.mimeType,
          parents: [settings.driveDataFolderId],
        },
        att.blob
      );
    }
  }

  return {
    pdfFileId: pdfResult.id,
    pdfUrl: pdfResult.webViewLink,
    dataFileId: dataResult.id,
  };
}
