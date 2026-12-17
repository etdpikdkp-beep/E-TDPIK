import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  LogOut,
  Printer,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  UploadCloud,
  XCircle,
  AlertTriangle,
  Eye,
  FileText,
  Paperclip,
} from 'lucide-react';
import {
  ADMIN_EMAIL,
  ATTACHMENT_LABELS,
  AssembledAttachment,
  BIDANG_USAHA_OPTIONS,
  DEFAULT_SIGNER,
  JENIS_PERMOHONAN_LABELS,
  JenisPermohonan,
  KABUPATEN_KOTA_KEPRI,
  RegistrationStatus,
  STATUS_LABELS,
  TdpikRegistration,
  WorkspaceSettings,
  formatIndonesianDate,
  generateDefaultTdpikNumber,
} from '../types/tdpik';
import {
  OperationType,
  db,
  googleSignIn,
  handleFirestoreError,
  logout,
} from '../lib/firebase';
import {
  buildCertificatePdfBlob,
  exportRegistrationsToCsv,
  registrationToCertificate,
  resolvePublicBaseUrl,
} from '../lib/certificatePdf';
import {
  WorkspaceAuthError,
  setupKepriWorkspaceResources,
  syncRegistrationsToSheet,
  uploadCertificateAndDataToDrive,
} from '../lib/googleWorkspace';
import {
  deleteRegistrationAttachments,
  loadRegistrationAttachments,
} from '../lib/attachments';
import { ConfirmDialog } from './ConfirmDialog';
import { CertificatePreview } from './CertificatePreview';

interface AdminDashboardProps {
  user: User | null;
  accessToken: string | null;
  isCheckingAuth: boolean;
  onAuthSuccess: (user: User, token: string) => void;
  onTokenInvalid: () => void;
}

type StatusFilter = 'ALL' | RegistrationStatus;

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  accessToken,
  isCheckingAuth,
  onAuthSuccess,
  onTokenInvalid,
}) => {
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [registrations, setRegistrations] = useState<TdpikRegistration[]>([]);
  const [loadingRows, setLoadingRows] = useState(false);
  const [settings, setSettings] = useState<WorkspaceSettings>({
    ...DEFAULT_SIGNER,
    nextSequenceNumber: 10,
  });

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Active inspection & editing state
  const [selectedReg, setSelectedReg] = useState<TdpikRegistration | null>(null);
  const [editDraft, setEditDraft] = useState<TdpikRegistration | null>(null);
  const [inspectorAttachments, setInspectorAttachments] = useState<
    AssembledAttachment[]
  >([]);
  const [loadingAttachments, setLoadingAttachments] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<{
    title: string;
    mimeType: string;
    url: string;
    fileName: string;
    isObjectUrl: boolean;
  } | null>(null);
  const [previewCertReg, setPreviewCertReg] =
    useState<TdpikRegistration | null>(null);

  // Workspace setup & settings modal state
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [customSheetIdInput, setCustomSheetIdInput] = useState('');
  const [signerDraft, setSignerDraft] = useState({
    kepalaDinasNama: DEFAULT_SIGNER.kepalaDinasNama,
    kepalaDinasPangkat: DEFAULT_SIGNER.kepalaDinasPangkat,
    kepalaDinasNip: DEFAULT_SIGNER.kepalaDinasNip,
    tempatTerbit: DEFAULT_SIGNER.tempatTerbit,
    nextSequenceNumber: 10,
    publicBaseUrl: '',
  });

  // Confirmation dialogs & feedback
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    details?: string[];
    confirmLabel: string;
    variant?: 'primary' | 'danger';
    action: () => Promise<void>;
  } | null>(null);

  const isAuthorizedAdmin =
    Boolean(user?.emailVerified) &&
    user?.email?.toLowerCase() === ADMIN_EMAIL;

  // Load workspace settings + registrations via Firestore when authorized admin is signed in
  useEffect(() => {
    if (!user || !isAuthorizedAdmin) {
      setRegistrations([]);
      return;
    }

    let active = true;
    setLoadingRows(true);

    const loadSettings = async () => {
      try {
        const snap = await getDoc(doc(db, 'app_settings', 'workspace'));
        if (active && snap.exists()) {
          const data = snap.data() as WorkspaceSettings;
          setSettings({ ...DEFAULT_SIGNER, nextSequenceNumber: 10, ...data });
          setSignerDraft({
            kepalaDinasNama:
              data.kepalaDinasNama || DEFAULT_SIGNER.kepalaDinasNama,
            kepalaDinasPangkat:
              data.kepalaDinasPangkat || DEFAULT_SIGNER.kepalaDinasPangkat,
            kepalaDinasNip: data.kepalaDinasNip || DEFAULT_SIGNER.kepalaDinasNip,
            tempatTerbit: data.tempatTerbit || DEFAULT_SIGNER.tempatTerbit,
            nextSequenceNumber: data.nextSequenceNumber || 10,
            publicBaseUrl: data.publicBaseUrl || '',
          });
          setCustomSheetIdInput(data.spreadsheetId || '');
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, 'app_settings/workspace');
      }
    };
    loadSettings();

    const q = query(
      collection(db, 'registrations'),
      orderBy('createdAt', 'desc'),
      limit(200)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (!active) return;
        const rows = snapshot.docs.map(
          (d) => ({ ...d.data(), id: d.id } as TdpikRegistration)
        );
        setRegistrations(rows);
        setLoadingRows(false);
      },
      (err) => {
        if (!active) return;
        setLoadingRows(false);
        handleFirestoreError(err, OperationType.LIST, 'registrations');
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [user, isAuthorizedAdmin]);

  const handleGoogleLogin = async () => {
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      onAuthSuccess(result.user, result.accessToken);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/cancelled-popup-request') {
        setAuthNotice(
          'Permintaan masuk Google sebelumnya dibatalkan. Silakan klik tombol masuk satu kali dan tunggu jendela Google muncul.'
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthNotice(
          'Jendela masuk Google ditutup sebelum proses selesai. Silakan coba lagi.'
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthNotice(
          'Pop-up browser diblokir. Izinkan pop-up untuk situs ini pada pengaturan browser Anda, lalu coba kembali.'
        );
      } else {
        setAuthNotice(
          'Proses masuk Google belum berhasil. Izinkan pop-up browser dan coba kembali.'
        );
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const openInspector = async (reg: TdpikRegistration) => {
    const seq = settings.nextSequenceNumber || registrations.length + 1;
    setSelectedReg(reg);
    setEditDraft({
      ...reg,
      jenisPermohonan: reg.jenisPermohonan || 'BARU',
      nomorTdpikLama: reg.nomorTdpikLama || '',
      nomorTdpik: reg.nomorTdpik || generateDefaultTdpikNumber(seq),
      tanggalTerbit: reg.tanggalTerbit || formatIndonesianDate(new Date()),
      tempatTerbit:
        reg.tempatTerbit || settings.tempatTerbit || DEFAULT_SIGNER.tempatTerbit,
      kepalaDinasNama:
        reg.kepalaDinasNama ||
        settings.kepalaDinasNama ||
        DEFAULT_SIGNER.kepalaDinasNama,
      kepalaDinasPangkat:
        reg.kepalaDinasPangkat ||
        settings.kepalaDinasPangkat ||
        DEFAULT_SIGNER.kepalaDinasPangkat,
      kepalaDinasNip:
        reg.kepalaDinasNip ||
        settings.kepalaDinasNip ||
        DEFAULT_SIGNER.kepalaDinasNip,
      catatanAdmin: reg.catatanAdmin || '',
    });

    setInspectorAttachments([]);
    setLoadingAttachments(true);
    try {
      const loaded = await loadRegistrationAttachments(reg.id);
      setInspectorAttachments(loaded);
    } catch {
      setInspectorAttachments([]);
    } finally {
      setLoadingAttachments(false);
    }
  };

  const closeInspector = () => {
    setSelectedReg(null);
    setEditDraft(null);
    setInspectorAttachments([]);
    setLoadingAttachments(false);
  };

  const openAttachmentPreview = (
    title: string,
    mimeType: string,
    fileName: string,
    blobOrDataUrl: Blob | string
  ) => {
    if (previewAttachment?.isObjectUrl) {
      URL.revokeObjectURL(previewAttachment.url);
    }
    if (typeof blobOrDataUrl === 'string') {
      setPreviewAttachment({
        title,
        mimeType,
        url: blobOrDataUrl,
        fileName,
        isObjectUrl: false,
      });
    } else {
      const objUrl = URL.createObjectURL(blobOrDataUrl);
      setPreviewAttachment({
        title,
        mimeType,
        url: objUrl,
        fileName,
        isObjectUrl: true,
      });
    }
  };

  const closeAttachmentPreview = () => {
    if (previewAttachment?.isObjectUrl) {
      URL.revokeObjectURL(previewAttachment.url);
    }
    setPreviewAttachment(null);
  };

  const ensureValidToken = (): string | null => {
    if (!accessToken) {
      setFeedback({
        type: 'info',
        text: 'Izin sesi Google Drive & Sheets belum aktif di sesi ini. Silakan klik tombol "Hubungkan Izin Google Drive & Sheets" terlebih dahulu.',
      });
      return null;
    }
    return accessToken;
  };

  const handleSetupWorkspace = (customId?: string) => {
    const token = ensureValidToken();
    if (!token) return;

    setConfirmState({
      open: true,
      title: customId
        ? 'Hubungkan ke Google Spreadsheet yang Ada?'
        : 'Buat & Hubungkan Folder Drive serta Google Spreadsheet?',
      description: customId
        ? `Aplikasi akan menghubungkan Spreadsheet ID "${customId}" dan menyiapkan folder arsip "e-TDPIK Dislautkan Kepri" di Google Drive akun ${user?.email}.`
        : `Aplikasi akan membuat folder "e-TDPIK Dislautkan Kepri" (beserta subfolder Sertifikat PDF & Arsip Data) dan Google Spreadsheet baru di akun ${user?.email}.`,
      details: [
        'Folder Drive: e-TDPIK Dislautkan Kepri / Sertifikat e-TDPIK (PDF) & Arsip Data Pembudidaya',
        customId
          ? `Spreadsheet Target: ${customId}`
          : 'Spreadsheet Baru: Database Pendaftar e-TDPIK Dislautkan Kepri',
      ],
      confirmLabel: 'Siapkan Integrasi',
      action: async () => {
        setBusyAction(true);
        try {
          const updated = await setupKepriWorkspaceResources(
            token,
            settings,
            customId
          );
          await setDoc(
            doc(db, 'app_settings', 'workspace'),
            {
              ...updated,
              kepalaDinasNama:
                updated.kepalaDinasNama || DEFAULT_SIGNER.kepalaDinasNama,
              kepalaDinasPangkat:
                updated.kepalaDinasPangkat || DEFAULT_SIGNER.kepalaDinasPangkat,
              kepalaDinasNip:
                updated.kepalaDinasNip || DEFAULT_SIGNER.kepalaDinasNip,
              tempatTerbit: updated.tempatTerbit || DEFAULT_SIGNER.tempatTerbit,
              nextSequenceNumber: updated.nextSequenceNumber || 10,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          setSettings(updated);
          setCustomSheetIdInput(updated.spreadsheetId || '');
          setFeedback({
            type: 'success',
            text: 'Google Drive dan Google Spreadsheets berhasil terhubung.',
          });
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            onTokenInvalid();
          }
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal menyiapkan Google Drive dan Sheets.',
          });
        } finally {
          setBusyAction(false);
          setConfirmState(null);
        }
      },
    });
  };

  const handleSyncAllToSheets = () => {
    const token = ensureValidToken();
    if (!token) return;
    if (!settings.spreadsheetId) {
      handleSetupWorkspace();
      return;
    }

    setConfirmState({
      open: true,
      title: 'Sinkronkan Semua Data ke Google Sheets?',
      description: `Operasi ini akan menulis dan memperbarui ${registrations.length} baris data pembudidaya pada tab pertama Google Spreadsheet yang terhubung.`,
      details: [
        `Spreadsheet: ${settings.sheetTitle || 'Tab Utama'} (${settings.spreadsheetId})`,
        `Total data disinkronkan: ${registrations.length} pendaftar`,
        `Akun Google: ${user?.email}`,
      ],
      confirmLabel: 'Sinkronkan Sekarang',
      action: async () => {
        setBusyAction(true);
        try {
          const res = await syncRegistrationsToSheet(
            token,
            settings.spreadsheetId!,
            registrations,
            settings.publicBaseUrl
          );
          setFeedback({
            type: 'success',
            text: `${res.updatedRows} data pembudidaya berhasil disinkronkan ke Google Sheets (${res.sheetTitle}).`,
          });
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            onTokenInvalid();
          }
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal menyinkronkan data ke Google Sheets.',
          });
        } finally {
          setBusyAction(false);
          setConfirmState(null);
        }
      },
    });
  };

  const handleVerifyAndIssue = () => {
    if (!editDraft || !selectedReg) return;
    if (!editDraft.nomorTdpik?.trim()) {
      setFeedback({
        type: 'error',
        text: 'Nomor TDPIK wajib diisi sebelum menerbitkan sertifikat.',
      });
      return;
    }

    const willSyncDrive = Boolean(accessToken && settings.driveCertFolderId);
    const willSyncSheet = Boolean(accessToken && settings.spreadsheetId);

    setConfirmState({
      open: true,
      title: `Terbitkan Sertifikat e-TDPIK untuk ${editDraft.nama}?`,
      description:
        'Tindakan ini akan mengesahkan pendaftaran, menerbitkan dokumen sertifikat e-TDPIK resmi berkode QR, dan menyimpannya ke repositori.',
      details: [
        `Nomor TDPIK: ${editDraft.nomorTdpik}`,
        `Status: TERBIT (Aktif untuk verifikasi kode QR)`,
        willSyncDrive
          ? `Google Drive (${user?.email}): Unggah PDF Sertifikat & Arsip JSON Pembudidaya`
          : 'Google Drive: Belum terhubung di sesi ini (sertifikat tetap terbit di basis data & dapat diunduh lokal)',
        willSyncSheet
          ? 'Google Sheets: Perbarui baris pendaftar otomatis'
          : 'Google Sheets: Belum tersinkron di sesi ini (dapat disinkronkan kapan saja)',
      ],
      confirmLabel: 'Terbitkan & Simpan',
      action: async () => {
        setBusyAction(true);
        try {
          const updatedReg: TdpikRegistration = {
            ...editDraft,
            status: 'TERBIT',
            verifiedBy: user?.email || ADMIN_EMAIL,
          };

          const certObj = registrationToCertificate(updatedReg);
          let driveResult: {
            pdfFileId: string;
            pdfUrl: string;
            dataFileId: string;
          } | null = null;

          if (accessToken && settings.driveCertFolderId) {
            const pdfBlob = await buildCertificatePdfBlob(
              certObj,
              settings.publicBaseUrl
            );
            const attachmentsToArchive = loadingAttachments
              ? await loadRegistrationAttachments(updatedReg.id)
              : inspectorAttachments;
            driveResult = await uploadCertificateAndDataToDrive(
              accessToken,
              settings,
              updatedReg,
              pdfBlob,
              attachmentsToArchive,
              settings.publicBaseUrl
            );
            updatedReg.drivePdfFileId = driveResult.pdfFileId;
            updatedReg.drivePdfUrl = driveResult.pdfUrl;
            updatedReg.driveDataFileId = driveResult.dataFileId;
          }

          const batch = writeBatch(db);
          const regRef = doc(db, 'registrations', updatedReg.id);
          const certRef = doc(db, 'issued_certificates', updatedReg.id);

          const regPayload: Record<string, unknown> = {
            id: updatedReg.id,
            jenisPermohonan: updatedReg.jenisPermohonan || 'BARU',
            nama: updatedReg.nama.trim(),
            noKtp: updatedReg.noKtp.trim(),
            alamatPemilik: updatedReg.alamatPemilik.trim(),
            telepon: updatedReg.telepon.trim(),
            bidangUsaha: updatedReg.bidangUsaha.trim(),
            jenisIkan: updatedReg.jenisIkan.trim(),
            saranaUsaha: updatedReg.saranaUsaha.trim(),
            luas: updatedReg.luas.trim(),
            produksi: updatedReg.produksi.trim(),
            lokasiUsaha: updatedReg.lokasiUsaha.trim(),
            titikKoordinat: updatedReg.titikKoordinat.trim(),
            desaKelurahan: updatedReg.desaKelurahan.trim(),
            kecamatan: updatedReg.kecamatan.trim(),
            kabupatenKota: updatedReg.kabupatenKota.trim(),
            provinsi: updatedReg.provinsi.trim(),
            izinLokasi: updatedReg.izinLokasi.trim() || '-',
            suratRekomendasi: updatedReg.suratRekomendasi.trim() || '-',
            status: 'TERBIT',
            nomorTdpik: updatedReg.nomorTdpik!.trim(),
            tanggalTerbit: updatedReg.tanggalTerbit!.trim(),
            tempatTerbit: updatedReg.tempatTerbit!.trim(),
            kepalaDinasNama: updatedReg.kepalaDinasNama!.trim(),
            kepalaDinasPangkat: updatedReg.kepalaDinasPangkat!.trim(),
            kepalaDinasNip: updatedReg.kepalaDinasNip!.trim(),
            catatanAdmin: (updatedReg.catatanAdmin || '').trim(),
            verifiedBy: user?.email || ADMIN_EMAIL,
            sheetsSynced: willSyncSheet,
            createdAt: selectedReg.createdAt,
            updatedAt: serverTimestamp(),
          };
          if (updatedReg.nomorTdpikLama && updatedReg.nomorTdpikLama.trim()) {
            regPayload.nomorTdpikLama = updatedReg.nomorTdpikLama.trim();
          }
          if (updatedReg.fotoDataUrl) regPayload.fotoDataUrl = updatedReg.fotoDataUrl;
          if (updatedReg.uploadedDocs && updatedReg.uploadedDocs.length > 0) {
            regPayload.uploadedDocs = updatedReg.uploadedDocs;
          }
          if (updatedReg.drivePdfFileId)
            regPayload.drivePdfFileId = updatedReg.drivePdfFileId;
          if (updatedReg.drivePdfUrl)
            regPayload.drivePdfUrl = updatedReg.drivePdfUrl;
          if (updatedReg.driveDataFileId)
            regPayload.driveDataFileId = updatedReg.driveDataFileId;

          let existingIssuedAt = serverTimestamp();
          if (selectedReg.status === 'TERBIT') {
            const existingCertSnap = await getDoc(certRef);
            if (existingCertSnap.exists() && existingCertSnap.data().issuedAt) {
              existingIssuedAt = existingCertSnap.data().issuedAt;
            }
          }

          const certPayload: Record<string, unknown> = {
            id: updatedReg.id,
            jenisPermohonan: updatedReg.jenisPermohonan || 'BARU',
            nomorTdpik: updatedReg.nomorTdpik!.trim(),
            nama: updatedReg.nama.trim(),
            noKtp: updatedReg.noKtp.trim(),
            alamatPemilik: updatedReg.alamatPemilik.trim(),
            telepon: updatedReg.telepon.trim(),
            bidangUsaha: updatedReg.bidangUsaha.trim(),
            jenisIkan: updatedReg.jenisIkan.trim(),
            saranaUsaha: updatedReg.saranaUsaha.trim(),
            luas: updatedReg.luas.trim(),
            produksi: updatedReg.produksi.trim(),
            lokasiUsaha: updatedReg.lokasiUsaha.trim(),
            titikKoordinat: updatedReg.titikKoordinat.trim(),
            desaKelurahan: updatedReg.desaKelurahan.trim(),
            kecamatan: updatedReg.kecamatan.trim(),
            kabupatenKota: updatedReg.kabupatenKota.trim(),
            provinsi: updatedReg.provinsi.trim(),
            izinLokasi: updatedReg.izinLokasi.trim() || '-',
            suratRekomendasi: updatedReg.suratRekomendasi.trim() || '-',
            tanggalTerbit: updatedReg.tanggalTerbit!.trim(),
            tempatTerbit: updatedReg.tempatTerbit!.trim(),
            kepalaDinasNama: updatedReg.kepalaDinasNama!.trim(),
            kepalaDinasPangkat: updatedReg.kepalaDinasPangkat!.trim(),
            kepalaDinasNip: updatedReg.kepalaDinasNip!.trim(),
            statusSertifikat: 'AKTIF',
            issuedAt: existingIssuedAt,
          };
          if (updatedReg.fotoDataUrl) certPayload.fotoDataUrl = updatedReg.fotoDataUrl;
          if (updatedReg.drivePdfUrl) certPayload.drivePdfUrl = updatedReg.drivePdfUrl;

          // Update sequence counter if newly issued
          if (selectedReg.status !== 'TERBIT') {
            batch.set(
              doc(db, 'app_settings', 'workspace'),
              {
                nextSequenceNumber: (settings.nextSequenceNumber || 10) + 1,
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
            setSettings((prev) => ({
              ...prev,
              nextSequenceNumber: (prev.nextSequenceNumber || 10) + 1,
            }));
          }

          batch.set(regRef, regPayload);
          batch.set(certRef, certPayload);
          await batch.commit();

          // Sync updated list to Google Sheets if connected
          if (accessToken && settings.spreadsheetId) {
            const nextList = registrations.map((r) =>
              r.id === updatedReg.id ? updatedReg : r
            );
            await syncRegistrationsToSheet(
              accessToken,
              settings.spreadsheetId,
              nextList,
              settings.publicBaseUrl
            );
          }

          closeInspector();
          setPreviewCertReg(updatedReg);
          setFeedback({
            type: 'success',
            text: driveResult
              ? `Sertifikat ${updatedReg.nomorTdpik} terbit dan dokumen serta lampiran berhasil diarsipkan ke Google Drive & Google Sheets.`
              : `Sertifikat ${updatedReg.nomorTdpik} berhasil diterbitkan.`,
          });
        } catch (err) {
          if (err instanceof WorkspaceAuthError) {
            onTokenInvalid();
          }
          setFeedback({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Gagal menerbitkan sertifikat e-TDPIK.',
          });
        } finally {
          setBusyAction(false);
          setConfirmState(null);
        }
      },
    });
  };

  const handleUpdateNonIssuedStatus = async (
    targetStatus: 'PERLU_PERBAIKAN' | 'DITOLAK'
  ) => {
    if (!editDraft || !selectedReg) return;
    setBusyAction(true);
    try {
      const batch = writeBatch(db);
      const regRef = doc(db, 'registrations', editDraft.id);
      const rawPayload: Record<string, unknown> = {
        ...editDraft,
        jenisPermohonan: editDraft.jenisPermohonan || 'BARU',
        status: targetStatus,
        verifiedBy: user?.email || ADMIN_EMAIL,
        createdAt: selectedReg.createdAt,
        updatedAt: serverTimestamp(),
      };
      if (!editDraft.nomorTdpikLama || !editDraft.nomorTdpikLama.trim()) {
        delete rawPayload.nomorTdpikLama;
      } else {
        rawPayload.nomorTdpikLama = editDraft.nomorTdpikLama.trim();
      }
      const payload = Object.fromEntries(
        Object.entries(rawPayload).filter(([, v]) => v !== undefined)
      );
      batch.set(regRef, payload);

      if (selectedReg.status === 'TERBIT') {
        const certRef = doc(db, 'issued_certificates', editDraft.id);
        const certSnap = await getDoc(certRef);
        if (certSnap.exists()) {
          batch.update(certRef, {
            statusSertifikat: 'DICABUT',
          });
        }
      }

      await batch.commit();
      closeInspector();
      setFeedback({
        type: 'info',
        text: `Status permohonan ${editDraft.nama} diperbarui menjadi "${STATUS_LABELS[targetStatus]}".`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `registrations/${editDraft.id}`);
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteRegistration = (reg: TdpikRegistration) => {
    setConfirmState({
      open: true,
      title: `Hapus Data Pendaftaran ${reg.nama}?`,
      description:
        'Data pendaftaran, dokumen lampiran pendukung, dan sertifikat terkait akan dihapus permanen dari pangkalan data aplikasi.',
      details: [`Kode: ${reg.id}`, `No. KTP: ${reg.noKtp}`],
      confirmLabel: 'Hapus Permanen',
      variant: 'danger',
      action: async () => {
        setBusyAction(true);
        try {
          await deleteRegistrationAttachments(reg.id);
          await deleteDoc(doc(db, 'registrations', reg.id));
          try {
            await deleteDoc(doc(db, 'issued_certificates', reg.id));
          } catch {
            // ignore if no cert exists
          }
          closeInspector();
          setFeedback({
            type: 'info',
            text: `Data pendaftaran ${reg.nama} telah dihapus.`,
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `registrations/${reg.id}`);
        } finally {
          setBusyAction(false);
          setConfirmState(null);
        }
      },
    });
  };

  const handleSaveSignerSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedUrl = signerDraft.publicBaseUrl.trim().replace(/\/+$/, '');
    if (cleanedUrl && !/^https?:\/\//i.test(cleanedUrl)) {
      setFeedback({
        type: 'error',
        text: 'URL Publik QR harus diawali dengan https:// atau http://.',
      });
      return;
    }
    setBusyAction(true);
    try {
      const nextPayload = {
        ...signerDraft,
        publicBaseUrl: cleanedUrl,
      };
      await setDoc(
        doc(db, 'app_settings', 'workspace'),
        {
          ...nextPayload,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setSettings((prev) => ({ ...prev, ...nextPayload }));
      setSignerDraft(nextPayload);
      setShowSettingsModal(false);
      setFeedback({
        type: 'success',
        text: 'Pengaturan pejabat penandatangan, penomoran, dan URL QR berhasil disimpan.',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'app_settings/workspace');
    } finally {
      setBusyAction(false);
    }
  };

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return registrations.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.nama.toLowerCase().includes(q) ||
        r.noKtp.includes(q) ||
        r.kabupatenKota.toLowerCase().includes(q) ||
        (r.nomorTdpik || '').toLowerCase().includes(q) ||
        (r.nomorTdpikLama || '').toLowerCase().includes(q) ||
        (JENIS_PERMOHONAN_LABELS[r.jenisPermohonan || 'BARU'] || '')
          .toLowerCase()
          .includes(q) ||
        r.id.toLowerCase().includes(q)
      );
    });
  }, [registrations, statusFilter, searchTerm]);

  const counts = useMemo(() => {
    return {
      ALL: registrations.length,
      MENUNGGU_VERIFIKASI: registrations.filter(
        (r) => r.status === 'MENUNGGU_VERIFIKASI'
      ).length,
      PERLU_PERBAIKAN: registrations.filter(
        (r) => r.status === 'PERLU_PERBAIKAN'
      ).length,
      TERBIT: registrations.filter((r) => r.status === 'TERBIT').length,
      DITOLAK: registrations.filter((r) => r.status === 'DITOLAK').length,
    };
  }, [registrations]);

  // Checking auth state
  if (isCheckingAuth) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
        <div className="w-8 h-8 border-2 border-[#0F2A4A] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm text-slate-600">
          Memeriksa sesi autentikasi Admin Dislautkan Kepri...
        </p>
      </div>
    );
  }

  // Signed-out Connect Screen (Zero mock data)
  if (!user) {
    return (
      <div className="max-w-2xl mx-auto bg-white border border-slate-200 rounded-xl p-8 sm:p-10 text-center">
        <div className="w-12 h-12 rounded-xl bg-slate-100 text-[#0F2A4A] flex items-center justify-center mx-auto mb-4">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h2 className="text-2xl font-bold text-slate-900">
          Panel Verifikasi Admin e-TDPIK
        </h2>
        <p className="text-sm text-slate-600 mt-2 max-w-lg mx-auto leading-relaxed">
          Masuk menggunakan akun Google administrator resmi (
          <span className="font-mono-tabular font-semibold text-slate-800">
            {ADMIN_EMAIL}
          </span>
          ) untuk memverifikasi pendaftaran pembudidaya, menerbitkan sertifikat
          e-TDPIK berkode QR, serta menyimpan data ke{' '}
          <span className="font-semibold">Google Spreadsheets</span> dan{' '}
          <span className="font-semibold">Google Drive</span>.
        </p>

        {authNotice && (
          <div className="mt-5 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-4 py-3 text-xs text-left">
            {authNotice}
          </div>
        )}

        <div className="mt-7 flex justify-center">
          <button
            type="button"
            disabled={isLoggingIn}
            onClick={handleGoogleLogin}
            className="gsi-material-button"
          >
            <div className="gsi-material-button-content-wrapper">
              <div className="gsi-material-button-icon">
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  style={{ display: 'block' }}
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
              </div>
              <span className="gsi-material-button-contents">
                {isLoggingIn ? 'Menghubungkan...' : 'Sign in with Google'}
              </span>
            </div>
          </button>
        </div>
      </div>
    );
  }

  // Wrong account guard
  if (!isAuthorizedAdmin) {
    return (
      <div className="max-w-xl mx-auto bg-white border border-red-200 rounded-xl p-8 text-center">
        <AlertTriangle className="w-10 h-10 text-red-600 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-slate-900">
          Akses Terbatas untuk Admin Dinas
        </h2>
        <p className="text-sm text-slate-600 mt-2">
          Anda masuk sebagai{' '}
          <span className="font-mono-tabular font-semibold">{user.email}</span>.
          Panel verifikasi data, Google Spreadsheets, dan Google Drive hanya
          dapat diakses oleh akun administrator{' '}
          <span className="font-mono-tabular font-semibold">{ADMIN_EMAIL}</span>.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => logout()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <LogOut className="w-4 h-4" />
            Keluar & Ganti Akun
          </button>
        </div>
      </div>
    );
  }

  // If previewing an issued/draft certificate
  if (previewCertReg) {
    return (
      <div className="space-y-4">
        <div className="no-print flex items-center justify-between bg-white border border-slate-200 rounded-xl px-5 py-3.5">
          <button
            type="button"
            onClick={() => setPreviewCertReg(null)}
            className="text-sm font-semibold text-[#0F2A4A] hover:underline"
          >
            ← Kembali ke Daftar Verifikasi Admin
          </button>
          <span className="text-xs text-slate-500 font-mono-tabular">
            {previewCertReg.id}
          </span>
        </div>
        <CertificatePreview
          certificate={registrationToCertificate(previewCertReg)}
          publicBaseUrl={settings.publicBaseUrl}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Admin Session & Workspace Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Panel Verifikasi Admin & Integrasi Google Workspace
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Masuk sebagai{' '}
              <span className="font-mono-tabular font-semibold text-slate-900">
                {user.email}
              </span>
              <span className="mx-2 text-slate-300" aria-hidden="true">
                ·
              </span>
              <span>
                {accessToken
                  ? 'Izin Google Sheets & Drive Aktif'
                  : 'Perlu otorisasi ulang sesi Google Drive & Sheets'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!accessToken && (
              <button
                type="button"
                disabled={isLoggingIn}
                onClick={handleGoogleLogin}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1E40AF] rounded-lg hover:bg-[#1E3A8A] transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoggingIn ? 'animate-spin' : ''}`} />
                {isLoggingIn ? 'Menghubungkan...' : 'Hubungkan Izin Drive & Sheets'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5" />
              Pejabat & Penomoran
            </button>
            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </div>

        {/* Google Sheets & Google Drive Toolbar */}
        <div className="pt-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
            <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/70">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                  Google Spreadsheets
                </span>
                {settings.spreadsheetUrl && (
                  <a
                    href={settings.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E40AF] hover:underline"
                  >
                    Buka Sheet
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1 truncate font-mono-tabular">
                {settings.spreadsheetId
                  ? `ID: ${settings.spreadsheetId}`
                  : 'Belum dibuat/dihubungkan'}
              </p>
            </div>

            <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/70">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <FolderOpen className="w-4 h-4 text-[#0F2A4A]" />
                  Google Drive ({ADMIN_EMAIL})
                </span>
                {settings.driveRootFolderUrl && (
                  <a
                    href={settings.driveRootFolderUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E40AF] hover:underline"
                  >
                    Buka Drive
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1 truncate">
                {settings.driveCertFolderId
                  ? 'Folder e-TDPIK Dislautkan Kepri siap'
                  : 'Folder arsip PDF & data belum dibuat'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleSetupWorkspace()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <UploadCloud className="w-4 h-4" />
              {settings.spreadsheetId
                ? 'Periksa / Siapkan Ulang Drive & Sheet'
                : 'Buat Otomatis Drive & Spreadsheet'}
            </button>
            <button
              type="button"
              onClick={handleSyncAllToSheets}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F2A4A] rounded-lg hover:bg-[#173D6B] transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Sinkronkan ke Google Sheets
            </button>
            <button
              type="button"
              onClick={() =>
                exportRegistrationsToCsv(registrations, settings.publicBaseUrl)
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Ekspor CSV
            </button>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Summary KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard label="Total Pendaftar" value={counts.ALL} />
        <KpiCard label="Menunggu Verifikasi" value={counts.MENUNGGU_VERIFIKASI} />
        <KpiCard label="Terbit e-TDPIK" value={counts.TERBIT} />
        <KpiCard
          label="Perbaikan / Ditolak"
          value={counts.PERLU_PERBAIKAN + counts.DITOLAK}
        />
      </section>

      {/* Filter & Data Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
            {(
              [
                ['ALL', `Semua (${counts.ALL})`],
                ['MENUNGGU_VERIFIKASI', `Menunggu (${counts.MENUNGGU_VERIFIKASI})`],
                ['TERBIT', `Terbit (${counts.TERBIT})`],
                ['PERLU_PERBAIKAN', `Perbaikan (${counts.PERLU_PERBAIKAN})`],
                ['DITOLAK', `Ditolak (${counts.DITOLAK})`],
              ] as [StatusFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === key
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari nama, NIK, nomor TDPIK..."
              className="w-full pl-9 pr-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E40AF] focus:bg-white"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Pembudidaya & NIK</th>
                <th className="py-3 px-4">Usaha Budidaya</th>
                <th className="py-3 px-4">Lokasi (Kab/Kota)</th>
                <th className="py-3 px-4">Nomor TDPIK</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loadingRows ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Memuat data pendaftar pembudidaya...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Belum ada data pendaftaran yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((reg) => (
                  <tr
                    key={reg.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-slate-900">{reg.nama}</p>
                      <p className="text-xs font-mono-tabular text-slate-500">
                        NIK {reg.noKtp} · {reg.telepon}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {JENIS_PERMOHONAN_LABELS[reg.jenisPermohonan || 'BARU']}
                        {reg.uploadedDocs && reg.uploadedDocs.length > 0
                          ? ` · ${reg.uploadedDocs.length} berkas`
                          : ''}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-slate-900 font-medium">
                        {reg.jenisIkan}
                      </p>
                      <p className="text-xs text-slate-500">
                        {reg.luas} · {reg.produksi}
                      </p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-slate-900">{reg.kabupatenKota}</p>
                      <p className="text-xs text-slate-500">
                        Kec. {reg.kecamatan}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 font-mono-tabular text-xs text-slate-700">
                      {reg.nomorTdpik || '—'}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusText status={reg.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        {reg.status === 'TERBIT' && (
                          <button
                            type="button"
                            onClick={() => setPreviewCertReg(reg)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Sertifikat
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openInspector(reg)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2A4A] rounded-md hover:bg-[#173D6B] whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Verifikasi
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Verification & Issuance Inspector Modal */}
      {selectedReg && editDraft && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 sm:p-7 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Verifikasi Data & Penerbitan e-TDPIK
                </h3>
                <p className="text-xs font-mono-tabular text-slate-500 mt-0.5">
                  Kode Pendaftaran: {selectedReg.id} ·{' '}
                  {JENIS_PERMOHONAN_LABELS[selectedReg.jenisPermohonan || 'BARU']} ·{' '}
                  Status: {STATUS_LABELS[selectedReg.status]}
                </p>
              </div>
              <button
                type="button"
                onClick={closeInspector}
                className="text-sm font-semibold text-slate-500 hover:text-slate-800"
              >
                Tutup
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Photo + Quick Links + Uploaded Supporting Documents */}
              <div className="space-y-5">
                <div className="w-32 h-44 border border-slate-300 rounded-lg bg-slate-50 flex items-center justify-center overflow-hidden">
                  {editDraft.fotoDataUrl ? (
                    <img
                      src={editDraft.fotoDataUrl}
                      alt={editDraft.nama}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-xs text-slate-400">Tanpa Foto</span>
                  )}
                </div>

                <div className="space-y-2 text-xs">
                  <p className="font-semibold text-slate-700">
                    Koordinat Lokasi Usaha
                  </p>
                  <p className="font-mono-tabular text-slate-600">
                    {editDraft.titikKoordinat}
                  </p>
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      editDraft.titikKoordinat
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#1E40AF] font-semibold hover:underline"
                  >
                    Tinjau Titik di Peta
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {editDraft.drivePdfUrl && (
                  <div className="text-xs">
                    <a
                      href={editDraft.drivePdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline"
                    >
                      Lihat PDF di Google Drive
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}

                {/* Supporting Documents Panel */}
                <div className="border-t border-slate-200 pt-4 space-y-2.5">
                  <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-[#1E40AF]" />
                    Dokumen Pendukung Pemohon
                  </p>

                  {editDraft.fotoDataUrl && (
                    <div className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 bg-slate-50">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={editDraft.fotoDataUrl}
                          alt="Foto Pemilik"
                          className="w-8 h-8 rounded object-cover border border-slate-300 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-800 truncate">
                            Foto Pemilik
                          </p>
                          <p className="text-[11px] text-slate-500">Pas foto 3x4</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            openAttachmentPreview(
                              'Foto Pemilik',
                              'image/jpeg',
                              `Foto_Pemilik_${editDraft.noKtp}.jpg`,
                              editDraft.fotoDataUrl!
                            )
                          }
                          className="px-2 py-1 text-[11px] font-semibold text-[#1E40AF] bg-white border border-slate-300 rounded hover:bg-slate-50"
                        >
                          Lihat
                        </button>
                      </div>
                    </div>
                  )}

                  {loadingAttachments ? (
                    <p className="text-xs text-slate-500">
                      Memuat berkas dokumen pemohon...
                    </p>
                  ) : inspectorAttachments.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      {editDraft.fotoDataUrl
                        ? 'Tidak ada berkas PDF/foto tambahan lainnya.'
                        : 'Pemohon belum mengunggah dokumen pendukung.'}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {inspectorAttachments.map((att) => (
                        <div
                          key={att.docKey}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 bg-slate-50"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {att.mimeType === 'application/pdf' ? (
                              <div className="w-8 h-8 rounded bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                                <FileText className="w-4 h-4 text-red-700" />
                              </div>
                            ) : (
                              <img
                                src={att.dataUrl}
                                alt={ATTACHMENT_LABELS[att.docKey]}
                                className="w-8 h-8 rounded object-cover border border-slate-300 shrink-0"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-800 truncate">
                                {ATTACHMENT_LABELS[att.docKey]}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {att.fileName}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                openAttachmentPreview(
                                  ATTACHMENT_LABELS[att.docKey],
                                  att.mimeType,
                                  att.fileName,
                                  att.blob
                                )
                              }
                              className="px-2 py-1 text-[11px] font-semibold text-[#1E40AF] bg-white border border-slate-300 rounded hover:bg-slate-50"
                            >
                              Lihat
                            </button>
                            <a
                              href={att.dataUrl}
                              download={att.fileName}
                              className="px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
                            >
                              Unduh
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Editable Verification Fields */}
              <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Jenis Permohonan *
                  </label>
                  <select
                    value={editDraft.jenisPermohonan || 'BARU'}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        jenisPermohonan: e.target.value as JenisPermohonan,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  >
                    <option value="BARU">Permohonan Baru</option>
                    <option value="PERPANJANGAN">Perpanjangan</option>
                    <option value="PERUBAHAN_DATA">Perubahan Data</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nomor TDPIK Lama (Bila Ada)
                  </label>
                  <input
                    type="text"
                    value={editDraft.nomorTdpikLama || ''}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        nomorTdpikLama: e.target.value,
                      })
                    }
                    placeholder="-"
                    className="w-full font-mono-tabular px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nomor TDPIK Terbit *
                  </label>
                  <input
                    type="text"
                    value={editDraft.nomorTdpik || ''}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, nomorTdpik: e.target.value })
                    }
                    className="w-full font-mono-tabular px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tanggal Dicatatkan *
                  </label>
                  <input
                    type="text"
                    value={editDraft.tanggalTerbit || ''}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        tanggalTerbit: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    1. Nama
                  </label>
                  <input
                    type="text"
                    value={editDraft.nama}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, nama: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    2. No. KTP
                  </label>
                  <input
                    type="text"
                    value={editDraft.noKtp}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        noKtp: e.target.value.replace(/\D/g, '').slice(0, 16),
                      })
                    }
                    className="w-full font-mono-tabular px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    3. Alamat Pemilik
                  </label>
                  <input
                    type="text"
                    value={editDraft.alamatPemilik}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        alamatPemilik: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    4. Telepon/HP
                  </label>
                  <input
                    type="text"
                    value={editDraft.telepon}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, telepon: e.target.value })
                    }
                    className="w-full font-mono-tabular px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    5. Bidang Usaha
                  </label>
                  <select
                    value={editDraft.bidangUsaha}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, bidangUsaha: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  >
                    {BIDANG_USAHA_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Jenis Ikan
                  </label>
                  <input
                    type="text"
                    value={editDraft.jenisIkan}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, jenisIkan: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sarana Usaha
                  </label>
                  <input
                    type="text"
                    value={editDraft.saranaUsaha}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        saranaUsaha: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Luas
                  </label>
                  <input
                    type="text"
                    value={editDraft.luas}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, luas: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Produksi
                  </label>
                  <input
                    type="text"
                    value={editDraft.produksi}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, produksi: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    6. Lokasi Usaha
                  </label>
                  <input
                    type="text"
                    value={editDraft.lokasiUsaha}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        lokasiUsaha: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Desa/Kelurahan
                  </label>
                  <input
                    type="text"
                    value={editDraft.desaKelurahan}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        desaKelurahan: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kecamatan
                  </label>
                  <input
                    type="text"
                    value={editDraft.kecamatan}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, kecamatan: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kabupaten/Kota
                  </label>
                  <select
                    value={editDraft.kabupatenKota}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        kabupatenKota: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  >
                    {KABUPATEN_KOTA_KEPRI.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    7. Izin Lokasi
                  </label>
                  <input
                    type="text"
                    value={editDraft.izinLokasi}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, izinLokasi: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    8. Surat Rekomendasi
                  </label>
                  <input
                    type="text"
                    value={editDraft.suratRekomendasi}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        suratRekomendasi: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Catatan Verifikasi Admin
                  </label>
                  <input
                    type="text"
                    value={editDraft.catatanAdmin || ''}
                    onChange={(e) =>
                      setEditDraft({
                        ...editDraft,
                        catatanAdmin: e.target.value,
                      })
                    }
                    placeholder="Opsional: alasan perbaikan atau catatan verifikasi"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleDeleteRegistration(selectedReg)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleUpdateNonIssuedStatus('PERLU_PERBAIKAN')}
                  className="px-3.5 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100"
                >
                  Tandai Perlu Perbaikan
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleUpdateNonIssuedStatus('DITOLAK')}
                  className="px-3.5 py-2 text-xs font-semibold text-red-800 bg-white border border-red-200 rounded-lg hover:bg-red-50"
                >
                  Tolak
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setPreviewCertReg(editDraft)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Pratinjau Sertifikat
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleVerifyAndIssue}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0F2A4A] rounded-lg hover:bg-[#173D6B] disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Verifikasi, Terbitkan & Simpan
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Settings & Custom Spreadsheet ID Modal */}
      {showSettingsModal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Pengaturan Pejabat & Spreadsheet
              </h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                Tutup
              </button>
            </div>

            <form onSubmit={handleSaveSignerSettings} className="space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Kepala Dinas Penandatangan
                </label>
                <input
                  type="text"
                  required
                  value={signerDraft.kepalaDinasNama}
                  onChange={(e) =>
                    setSignerDraft({
                      ...signerDraft,
                      kepalaDinasNama: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pangkat / Golongan
                  </label>
                  <input
                    type="text"
                    required
                    value={signerDraft.kepalaDinasPangkat}
                    onChange={(e) =>
                      setSignerDraft({
                        ...signerDraft,
                        kepalaDinasPangkat: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    NIP
                  </label>
                  <input
                    type="text"
                    required
                    value={signerDraft.kepalaDinasNip}
                    onChange={(e) =>
                      setSignerDraft({
                        ...signerDraft,
                        kepalaDinasNip: e.target.value,
                      })
                    }
                    className="w-full font-mono-tabular px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tempat Dicatatkan
                  </label>
                  <input
                    type="text"
                    required
                    value={signerDraft.tempatTerbit}
                    onChange={(e) =>
                      setSignerDraft({
                        ...signerDraft,
                        tempatTerbit: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nomor Urut TDPIK Berikutnya
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={999999}
                    required
                    value={signerDraft.nextSequenceNumber}
                    onChange={(e) =>
                      setSignerDraft({
                        ...signerDraft,
                        nextSequenceNumber: Number(e.target.value) || 1,
                      })
                    }
                    className="w-full font-mono-tabular px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  URL Publik Aplikasi untuk Barcode QR (Opsional)
                </label>
                <input
                  type="url"
                  value={signerDraft.publicBaseUrl}
                  onChange={(e) =>
                    setSignerDraft({
                      ...signerDraft,
                      publicBaseUrl: e.target.value,
                    })
                  }
                  placeholder={resolvePublicBaseUrl()}
                  className="w-full font-mono-tabular px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Kosongkan untuk otomatis memakai URL publik aplikasi ({resolvePublicBaseUrl()}). Isi jika Anda mempublikasikan ke domain khusus agar hasil scan QR tidak terkena 403.
                </p>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Hubungkan Google Spreadsheet ID Tertentu (Opsional)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customSheetIdInput}
                    onChange={(e) => setCustomSheetIdInput(e.target.value)}
                    placeholder="Paste ID Spreadsheet dari URL Google Sheets"
                    className="flex-1 font-mono-tabular px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setShowSettingsModal(false);
                      handleSetupWorkspace(customSheetIdInput);
                    }}
                    className="px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 whitespace-nowrap"
                  >
                    Tautkan ID
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0F2A4A] rounded-lg hover:bg-[#173D6B]"
                >
                  Simpan Pengaturan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inline Attachment Preview Modal (Safe for iframe without window.open) */}
      {previewAttachment && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900 truncate">
                  {previewAttachment.title}
                </h4>
                <p className="text-xs text-slate-500 truncate">
                  {previewAttachment.fileName}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewAttachment.url}
                  download={previewAttachment.fileName}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh File
                </a>
                <button
                  type="button"
                  onClick={closeAttachmentPreview}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F2A4A] rounded-lg hover:bg-[#173D6B]"
                >
                  Tutup
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 p-4 overflow-auto flex items-center justify-center min-h-[60vh]">
              {previewAttachment.mimeType === 'application/pdf' ? (
                <iframe
                  src={previewAttachment.url}
                  title={previewAttachment.title}
                  className="w-full h-[72vh] rounded border border-slate-300 bg-white"
                />
              ) : (
                <img
                  src={previewAttachment.url}
                  alt={previewAttachment.title}
                  className="max-w-full max-h-[72vh] object-contain rounded border border-slate-300 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for all Drive/Sheets/Delete Mutations */}
      {confirmState && (
        <ConfirmDialog
          open={confirmState.open}
          title={confirmState.title}
          description={confirmState.description}
          details={confirmState.details}
          confirmLabel={confirmState.confirmLabel}
          variant={confirmState.variant}
          busy={busyAction}
          onConfirm={confirmState.action}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </div>
  );
};

function KpiCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">
        {value}
      </p>
    </div>
  );
}

function StatusText({ status }: { status: RegistrationStatus }) {
  if (status === 'TERBIT') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5" />
        {STATUS_LABELS[status]}
      </span>
    );
  }
  if (status === 'PERLU_PERBAIKAN') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
        <AlertTriangle className="w-3.5 h-3.5" />
        {STATUS_LABELS[status]}
      </span>
    );
  }
  if (status === 'DITOLAK') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
        <XCircle className="w-3.5 h-3.5" />
        {STATUS_LABELS[status]}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
      <Clock className="w-3.5 h-3.5 text-slate-500" />
      {STATUS_LABELS[status]}
    </span>
  );
}
