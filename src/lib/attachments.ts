import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { AssembledAttachment, AttachmentDocKey } from '../types/tdpik';
import { OperationType, db, handleFirestoreError } from './firebase';

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const CHUNK_SIZE = 550_000;

export interface PendingUploadFile {
  docKey: AttachmentDocKey;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'application/pdf';
  fileSize: number;
  base64Payload: string;
  previewUrl: string;
}

export async function compressImageForForm(
  file: File,
  maxWidth = 1000,
  quality = 0.82
): Promise<{ dataUrl: string; base64Payload: string; fileSize: number }> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`Ukuran file "${file.name}" melebihi batas maksimal 2 MB.`);
  }
  const lowerName = file.name.toLowerCase();
  const isImage =
    file.type === 'image/jpeg' ||
    file.type === 'image/png' ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.png');
  if (!isImage) {
    throw new Error(`File "${file.name}" harus berformat PNG atau JPG.`);
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Gagal memproses gambar.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64Payload = dataUrl.split(',')[1] || '';
        resolve({
          dataUrl,
          base64Payload,
          fileSize: Math.round((base64Payload.length * 3) / 4),
        });
      };
      img.onerror = () => reject(new Error('File gambar tidak valid atau rusak.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

export async function readPdfForUpload(
  file: File,
  docKey: 'suratPermohonan' | 'nib'
): Promise<PendingUploadFile> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`Ukuran file "${file.name}" melebihi batas maksimal 2 MB.`);
  }
  const lowerName = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
  if (!isPdf) {
    throw new Error(`File "${file.name}" harus berformat PDF.`);
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca file PDF.'));
    reader.readAsDataURL(file);
  });

  const base64Payload = dataUrl.split(',')[1] || '';
  if (!base64Payload) {
    throw new Error('File PDF kosong atau tidak dapat dibaca.');
  }

  return {
    docKey,
    fileName: file.name.slice(0, 180),
    mimeType: 'application/pdf',
    fileSize: file.size,
    base64Payload,
    previewUrl: '',
  };
}

export async function saveRegistrationAttachments(
  regId: string,
  attachments: PendingUploadFile[]
): Promise<void> {
  for (const att of attachments) {
    const totalChunks = Math.max(
      1,
      Math.ceil(att.base64Payload.length / CHUNK_SIZE)
    );
    for (let i = 0; i < totalChunks; i++) {
      const chunk = att.base64Payload.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      const attId = `${att.docKey}_${i}`;
      const path = `registrations/${regId}/attachments/${attId}`;
      try {
        await setDoc(doc(db, 'registrations', regId, 'attachments', attId), {
          docKey: att.docKey,
          fileName: att.fileName,
          mimeType: att.mimeType,
          fileSize: att.fileSize,
          chunkIndex: i,
          totalChunks,
          dataChunk: chunk,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    }
  }
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export async function loadRegistrationAttachments(
  regId: string
): Promise<AssembledAttachment[]> {
  const path = `registrations/${regId}/attachments`;
  try {
    const q = query(
      collection(db, 'registrations', regId, 'attachments'),
      limit(50)
    );
    const snap = await getDocs(q);
    if (snap.empty) return [];

    interface RawChunk {
      docKey: AttachmentDocKey;
      fileName: string;
      mimeType: 'image/jpeg' | 'image/png' | 'application/pdf';
      fileSize: number;
      chunkIndex: number;
      totalChunks: number;
      dataChunk: string;
    }

    const grouped = new Map<AttachmentDocKey, RawChunk[]>();
    snap.docs.forEach((d) => {
      const data = d.data() as RawChunk;
      const list = grouped.get(data.docKey) || [];
      list.push(data);
      grouped.set(data.docKey, list);
    });

    const result: AssembledAttachment[] = [];
    grouped.forEach((chunks, docKey) => {
      chunks.sort((a, b) => a.chunkIndex - b.chunkIndex);
      const first = chunks[0];
      const fullBase64 = chunks.map((c) => c.dataChunk).join('');
      const dataUrl = `data:${first.mimeType};base64,${fullBase64}`;
      const blob = base64ToBlob(fullBase64, first.mimeType);
      result.push({
        docKey,
        fileName: first.fileName,
        mimeType: first.mimeType,
        fileSize: first.fileSize,
        dataUrl,
        blob,
      });
    });

    return result;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteRegistrationAttachments(
  regId: string
): Promise<void> {
  const path = `registrations/${regId}/attachments`;
  try {
    const q = query(
      collection(db, 'registrations', regId, 'attachments'),
      limit(50)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      await deleteDoc(doc(db, 'registrations', regId, 'attachments', d.id));
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
