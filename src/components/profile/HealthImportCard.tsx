'use client';

import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Activity, Copy, KeyRound, Smartphone, Trash2 } from 'lucide-react';
import { createHealthImportTokenAction, getHealthImportStatusAction, revokeHealthImportTokenAction, type HealthImportStatus } from '@/actions/health-import';

/**
 * Connects Apple Health (via an iPhone Shortcut) or Health Connect (via an Android automation app):
 * the user creates a personal key and the automation posts steps, sleep and weight to the import URL.
 */
export function HealthImportCard({ isEn = false }: { isEn?: boolean }) {
  const [status, setStatus] = useState<HealthImportStatus | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState('');

  useEffect(() => {
    let cancelled = false;
    getHealthImportStatusAction().then((res) => { if (!cancelled && res.success && res.data) setStatus(res.data); });
    // Read once on mount; window is not available during server rendering.
    queueMicrotask(() => { if (!cancelled) setOrigin(window.location.origin); });
    return () => { cancelled = true; };
  }, []);

  const url = `${origin}/api/health/import`;
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success(isEn ? 'Copied.' : 'Kopyalandı.'); }
    catch { toast.error(isEn ? 'Could not copy.' : 'Kopyalanamadı.'); }
  };

  const create = async () => {
    if (status?.hasToken && !confirm(isEn ? 'The old key will stop working. Continue?' : 'Eski anahtar çalışmayı bırakacak. Devam edilsin mi?')) return;
    setBusy(true);
    const res = await createHealthImportTokenAction();
    setBusy(false);
    if (!res.success || !res.token) return toast.error(res.error || (isEn ? 'Could not create key.' : 'Anahtar oluşturulamadı.'));
    setToken(res.token);
    setStatus({ hasToken: true, lastUsedAt: null, lastImport: null });
  };

  const revoke = async () => {
    if (!confirm(isEn ? 'Disconnect? Your Shortcut will stop sending data.' : 'Bağlantı kesilsin mi? Kestirme artık veri gönderemez.')) return;
    setBusy(true);
    const res = await revokeHealthImportTokenAction();
    setBusy(false);
    if (!res.success) return toast.error(res.error || 'Hata');
    setToken(null);
    setStatus({ hasToken: false, lastUsedAt: null, lastImport: null });
  };

  const sampleBody = '{ "steps": 8412, "sleep_minutes": 435, "weight_kg": 84.6 }';

  return (
    <div className="bg-[var(--surface-container-low)] border border-[var(--outline)] rounded-xl p-6 shadow-xl flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-[#8ec13b]/10 border border-[#8ec13b]/30 flex items-center justify-center text-[#8ec13b]"><Activity size={18} /></div>
        <div>
          <h3 className="text-lg font-bold text-white">{isEn ? 'Apple Health / Health Connect' : 'Apple Sağlık / Health Connect'}</h3>
          <p className="text-xs text-[var(--on-surface-variant)]">{isEn ? 'Steps, sleep and weight arrive on their own every day.' : 'Adım, uyku ve kilo her gün kendiliğinden gelsin.'}</p>
        </div>
      </div>

      {status?.lastUsedAt && (
        <p className="text-xs text-[#8ec13b]">
          {isEn ? 'Last import: ' : 'Son aktarım: '}{new Date(status.lastUsedAt).toLocaleString(isEn ? 'en-GB' : 'tr-TR')}
          {status.lastImport && Array.isArray(status.lastImport.errors) && (status.lastImport.errors as string[]).length > 0 && (
            <span className="block text-amber-300">{(status.lastImport.errors as string[]).join(' · ')}</span>
          )}
        </p>
      )}

      {token ? (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-amber-200">{isEn ? 'Copy the key now; it is shown only once.' : 'Anahtarı şimdi kopyala; sadece bir kez gösterilir.'}</p>
          {[{ label: 'URL', value: url }, { label: isEn ? 'Header' : 'Başlık', value: `Authorization: Bearer ${token}` }].map((row) => (
            <div key={row.label} className="flex items-center gap-2">
              <span className="text-[10px] uppercase tracking-wider text-[var(--on-surface-variant)] w-14 shrink-0">{row.label}</span>
              <code className="flex-1 min-w-0 truncate text-[11px] bg-black/40 border border-white/10 rounded-lg px-2 py-1.5 text-white">{row.value}</code>
              <button type="button" onClick={() => copy(row.label === 'URL' ? row.value : token)} aria-label={isEn ? 'Copy' : 'Kopyala'} className="min-h-9 min-w-9 flex items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 text-white cursor-pointer"><Copy size={14} /></button>
            </div>
          ))}
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={create} className="flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[var(--primary)] text-black font-bold text-sm cursor-pointer disabled:opacity-50">
          <KeyRound size={16} /> {status?.hasToken ? (isEn ? 'Create a new key' : 'Yeni anahtar oluştur') : (isEn ? 'Connect (create key)' : 'Bağla (anahtar oluştur)')}
        </button>
      )}

      <details className="text-xs text-white/80 leading-6">
        <summary className="cursor-pointer text-white font-semibold flex items-center gap-2"><Smartphone size={14} /> {isEn ? 'iPhone setup (Shortcuts, 2 minutes)' : 'iPhone kurulumu (Kestirmeler, 2 dakika)'}</summary>
        <ol className="list-decimal pl-5 mt-2 space-y-1">
          <li>{isEn ? 'Shortcuts → Automation → New → Time of Day: 23:30, every day, Run Immediately.' : 'Kestirmeler → Otomasyon → Yeni → Günün Saati: 23:30, her gün, "Hemen Çalıştır".'}</li>
          <li>{isEn ? 'Add "Find Health Samples": Steps, start date is today → "Calculate Statistics": Sum.' : '"Sağlık Örneklerini Bul" ekle: Adımlar, başlangıç tarihi bugün → ardından "İstatistikleri Hesapla": Toplam.'}</li>
          <li>{isEn ? 'Optional: same for "Sleep Analysis" (duration, in minutes) and the latest "Weight".' : 'İstersen aynısını "Uyku Analizi" (süre, dakika) ve son "Ağırlık" için de ekle.'}</li>
          <li>{isEn ? 'Add "Get Contents of URL": the URL above, Method POST, Header Authorization = Bearer <key>, Request Body JSON:' : '"URL İçeriklerini Al" ekle: yukarıdaki URL, Yöntem POST, Başlık Authorization = Bearer <anahtar>, İstek Gövdesi JSON:'}</li>
        </ol>
        <code className="block mt-2 text-[11px] bg-black/40 border border-white/10 rounded-lg px-2 py-1.5 text-white break-all">{sampleBody}</code>
        <p className="mt-2 text-[var(--on-surface-variant)]">{isEn ? 'Send only the fields you have; "date" (YYYY-MM-DD) is optional and defaults to today.' : 'Sadece elindeki alanları gönder; "date" (YYYY-AA-GG) opsiyonel, göndermezsen bugün sayılır.'}</p>
      </details>
      <details className="text-xs text-white/80 leading-6">
        <summary className="cursor-pointer text-white font-semibold flex items-center gap-2"><Smartphone size={14} /> Android (Health Connect)</summary>
        <p className="mt-2">{isEn ? 'Google retired the Fit web API and Health Connect has no web access, so use an automation app that can read Health Connect and send an HTTP request (for example Tasker). Send the same POST, header and JSON as above.' : "Google Fit'in web API'si kapatıldı ve Health Connect'e web'den erişilemiyor. Health Connect'i okuyup HTTP isteği atabilen bir otomasyon uygulaması (örneğin Tasker) ile yukarıdaki POST, başlık ve JSON'u aynen gönder."}</p>
      </details>

      {status?.hasToken && (
        <button type="button" disabled={busy} onClick={revoke} className="self-start flex items-center gap-1.5 text-xs text-red-300 hover:text-red-200 cursor-pointer disabled:opacity-50">
          <Trash2 size={13} /> {isEn ? 'Disconnect' : 'Bağlantıyı kes'}
        </button>
      )}
    </div>
  );
}
