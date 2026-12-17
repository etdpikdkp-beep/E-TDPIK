import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  clearAccessToken,
  initAuth,
} from './lib/firebase';
import { RegistrationForm } from './components/RegistrationForm';
import { AdminDashboard } from './components/AdminDashboard';
import { VerifyDocumentView } from './components/VerifyDocumentView';
import { KEPRI_EMBLEM_SRC } from './lib/certificatePdf';

type ActiveView = 'register' | 'verify' | 'admin';

const HERO_IMAGE_SRC =
  '/src/assets/images/hero_kepri_aquaculture_1797405396214.jpg';

function parseInitialRoute(): { view: ActiveView; docId: string } {
  if (typeof window === 'undefined') {
    return { view: 'register', docId: '' };
  }
  const params = new URLSearchParams(window.location.search);
  const verifyParam = (params.get('verify') || params.get('dokumen') || '').trim();
  if (verifyParam) {
    return { view: 'verify', docId: verifyParam };
  }
  const pathMatch = window.location.pathname.match(/^\/verify\/([a-zA-Z0-9_-]+)\/?$/);
  if (pathMatch?.[1]) {
    return { view: 'verify', docId: pathMatch[1] };
  }
  if (params.get('tab') === 'admin') {
    return { view: 'admin', docId: '' };
  }
  return { view: 'register', docId: '' };
}

export default function App() {
  const initialRoute = parseInitialRoute();
  const [activeView, setActiveView] = useState<ActiveView>(initialRoute.view);
  const [verifyDocId, setVerifyDocId] = useState<string>(initialRoute.docId);

  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    const handlePopState = () => {
      const next = parseInitialRoute();
      setActiveView(next.view);
      if (next.docId) setVerifyDocId(next.docId);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const unsubscribe = initAuth((signedInUser, token) => {
      setUser(signedInUser);
      setAccessToken(token);
      setIsCheckingAuth(false);
    });
    return unsubscribe;
  }, []);

  const navigateTo = (view: ActiveView, docId?: string) => {
    setActiveView(view);
    const url = new URL(window.location.href);
    url.searchParams.delete('verify');
    url.searchParams.delete('dokumen');
    url.searchParams.delete('tab');
    if (view === 'verify' && docId) {
      setVerifyDocId(docId);
      url.searchParams.set('verify', docId);
    } else if (view === 'admin') {
      url.searchParams.set('tab', 'admin');
    }
    window.history.replaceState({}, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F8FB] text-[#0F172A]">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="no-print bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => navigateTo('register')}
            className="font-display text-lg font-extrabold tracking-tight text-[#0F2A4A] whitespace-nowrap shrink-0"
          >
            e-TDPIK Dislautkan Kepri
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => navigateTo('register')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'register'
                  ? 'text-[#0F2A4A] font-semibold underline underline-offset-8'
                  : ''
              }`}
            >
              Pendaftaran
            </button>
            <button
              type="button"
              onClick={() => navigateTo('verify', verifyDocId)}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'verify'
                  ? 'text-[#0F2A4A] font-semibold underline underline-offset-8'
                  : ''
              }`}
            >
              Cek Dokumen
            </button>
            <button
              type="button"
              onClick={() => navigateTo('admin')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'admin'
                  ? 'text-[#0F2A4A] font-semibold underline underline-offset-8'
                  : ''
              }`}
            >
              Panel Admin
            </button>
            <a
              href="#panduan-layanan"
              onClick={() => {
                if (activeView !== 'register') navigateTo('register');
              }}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              Panduan
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() =>
                navigateTo(activeView === 'admin' ? 'register' : 'admin')
              }
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F2A4A] rounded-lg hover:bg-[#173D6B] transition-colors whitespace-nowrap shrink-0"
            >
              {activeView === 'admin' ? 'Form Pembudidaya' : 'Admin Verifikasi'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        {activeView === 'register' && (
          <>
            {/* Editorial Institutional Hero Banner */}
            <section className="no-print relative rounded-xl overflow-hidden border border-slate-200 bg-[#0B1F38]">
              {!heroImgFailed && (
                <img
                  src={HERO_IMAGE_SRC}
                  alt="Keramba Jaring Apung Pembudidaya Ikan Kepulauan Riau"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover"
                />
              )}
              <div className="relative z-10 bg-gradient-to-r from-[#0B1F38]/95 via-[#0B1F38]/85 to-[#0B1F38]/60 px-6 py-8 sm:px-10 sm:py-11">
                <div className="max-w-2xl space-y-3">
                  <div className="flex items-center gap-3 text-xs font-medium text-sky-200">
                    <img
                      src={KEPRI_EMBLEM_SRC}
                      alt="Lambang Provinsi Kepulauan Riau"
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded bg-white p-0.5 object-contain"
                    />
                    <span>Dinas Kelautan dan Perikanan Provinsi Kepulauan Riau</span>
                  </div>
                  <h1 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight text-balance">
                    Layanan Elektronik Tanda Daftar Pembudidaya Ikan Kecil
                  </h1>
                  <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
                    Pendaftaran terbuka bagi pembudidaya ikan kecil di wilayah
                    Kepulauan Riau. Setiap data permohonan diverifikasi petugas,
                    diarsipkan secara digital, dan diterbitkan dalam bentuk
                    sertifikat resmi e-TDPIK berkode QR.
                  </p>
                </div>
              </div>
            </section>

            {/* Mobile Quick Navigation */}
            <div className="no-print flex md:hidden items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => navigateTo('register')}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0F2A4A] text-white whitespace-nowrap"
              >
                Formulir Pendaftaran
              </button>
              <button
                type="button"
                onClick={() => navigateTo('verify', verifyDocId)}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 whitespace-nowrap"
              >
                Cek Dokumen QR
              </button>
              <button
                type="button"
                onClick={() => navigateTo('admin')}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-white border border-slate-300 text-slate-700 whitespace-nowrap"
              >
                Panel Admin
              </button>
            </div>

            <RegistrationForm
              onLookupDocument={(docId) => navigateTo('verify', docId)}
            />

            {/* Alur Layanan Section */}
            <section
              id="panduan-layanan"
              className="no-print bg-white border border-slate-200 rounded-xl p-6 sm:p-8"
            >
              <h2 className="text-lg font-bold text-slate-900 mb-5">
                Alur Penerbitan Sertifikat e-TDPIK Dislautkan Kepri
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
                <div className="space-y-1.5">
                  <p className="text-xs font-mono-tabular font-semibold text-[#1E40AF]">
                    01. Pengajuan Pembudidaya
                  </p>
                  <p className="font-semibold text-slate-900">
                    Pengisian Data Terbuka
                  </p>
                  <p className="text-slate-600 leading-relaxed">
                    Pembudidaya mengisi formulir identitas, rincian sarana
                    budidaya, titik koordinat usaha, surat rekomendasi, dan pas
                    foto tanpa perlu masuk akun.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-mono-tabular font-semibold text-[#1E40AF]">
                    02. Verifikasi & Arsip Admin
                  </p>
                  <p className="font-semibold text-slate-900">
                    Validasi & Sinkronisasi Sheets/Drive
                  </p>
                  <p className="text-slate-600 leading-relaxed">
                    Admin Dinas Kelautan dan Perikanan memeriksa kelengkapan
                    data, menyinkronkan ke Google Spreadsheets, dan mengarsipkan
                    berkas ke Google Drive resmi.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-mono-tabular font-semibold text-[#1E40AF]">
                    03. Dokumen Terbit & Kode QR
                  </p>
                  <p className="font-semibold text-slate-900">
                    Cetak PDF & Verifikasi Instan
                  </p>
                  <p className="text-slate-600 leading-relaxed">
                    Sertifikat TDPIK terbit dilengkapi tanda tangan Kepala
                    Dinas dan kode QR yang mengarah langsung ke dokumen digital
                    e-TDPIK terverifikasi.
                  </p>
                </div>
              </div>
            </section>
          </>
        )}

        {activeView === 'verify' && (
          <VerifyDocumentView
            certId={verifyDocId}
            onBackToForm={() => navigateTo('register')}
            onSearchAnother={(newId) => navigateTo('verify', newId)}
          />
        )}

        {activeView === 'admin' && (
          <AdminDashboard
            user={user}
            accessToken={accessToken}
            isCheckingAuth={isCheckingAuth}
            onAuthSuccess={(signedInUser, token) => {
              setUser(signedInUser);
              setAccessToken(token);
            }}
            onTokenInvalid={() => {
              clearAccessToken();
              setAccessToken(null);
            }}
          />
        )}
      </main>

      <footer className="no-print border-t border-slate-200 bg-white mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
          <p>
            © {new Date().getFullYear()} Dinas Kelautan dan Perikanan Provinsi
            Kepulauan Riau · Layanan Elektronik TDPIK
          </p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigateTo('register')}
              className="hover:text-slate-800"
            >
              Pendaftaran
            </button>
            <button
              type="button"
              onClick={() => navigateTo('verify', verifyDocId)}
              className="hover:text-slate-800"
            >
              Verifikasi QR
            </button>
            <button
              type="button"
              onClick={() => navigateTo('admin')}
              className="hover:text-slate-800"
            >
              Admin
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
