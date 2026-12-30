'use client';

import { useEffect, useState } from 'react';
import { lastPageDay, suggestPageNames } from '@/lib/page-names';
import toast from 'react-hot-toast';
import { Archive, ArrowLeft, BookOpen, Check, FilePlus2, Landmark, Pencil, Search, Trash2, X } from 'lucide-react';
import { DeletePagePanel } from '@/components/ui/DeletePagePanel';
import type { PageDeleteMode } from '@/lib/page-delete-rules';
import {
  getCompanyPageCarryOverAction,
  getCompanyPageDetailAction,
  listCompanyPagesAction,
  renameCompanyPageAction,
  startNewCompanyPageAction,
  deleteCompanyPageAction,
  type CompanyPageDetail,
  type CompanyPageSummary,
} from '@/actions/company';
import { trDay } from '@/lib/weekly-summary';

const inputClass = 'min-h-11 w-full rounded-xl border border-white/10 bg-black/25 px-3 text-sm text-white outline-none transition focus:border-[var(--primary)]';
type Mode = 'keep' | 'reset' | 'custom';


/** Company pages: archive the records so far, choose which account balances carry over, browse old pages. */
export function CompanyPagesModal({ companyId, formatMoney, onClose, onChanged }: { companyId: string; formatMoney: (n: number) => string; onClose: () => void; onChanged: () => void }) {
  const fmtDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  const today = trDay(new Date());

  const [loaded, setLoaded] = useState(false);
  const [pages, setPages] = useState<CompanyPageSummary[]>([]);
  const [current, setCurrent] = useState<{ name: string | null; startDay: string | null }>({ name: null, startDay: null });
  const [canManage, setCanManage] = useState(false);
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);

  const [step, setStep] = useState<'list' | 'confirm' | 'detail'>('list');
  const [name, setName] = useState('');
  const [nextName, setNextName] = useState('');
  const [mode, setMode] = useState<Mode>('keep');
  const [carry, setCarry] = useState<{ accounts: { id: string; name: string; type: string; balance: number }[]; income: number; expense: number; count: number } | null>(null);
  const [resetIds, setResetIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const [detail, setDetail] = useState<CompanyPageDetail | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [query, setQuery] = useState('');
  const [deleting, setDeleting] = useState(false);

  const apply = (res: Awaited<ReturnType<typeof listCompanyPagesAction>>) => {
    if (res.success) { setPages(res.pages || []); setCurrent(res.current || { name: null, startDay: null }); setCanManage(!!res.canManage); }
    else toast.error(res.error || 'Sayfalar yüklenemedi.');
    setLoaded(true);
  };

  useEffect(() => {
    let cancelled = false;
    listCompanyPagesAction(companyId).then((res) => { if (!cancelled) apply(res); });
    return () => { cancelled = true; };
  }, [companyId]);

  const openConfirm = async () => {
    const names = suggestPageNames(today);
    setName(current.name || names.closing); setNextName(names.next);
    setMode('keep'); setResetIds(new Set()); setCarry(null); setStep('confirm');
    const res = await getCompanyPageCarryOverAction(companyId);
    if (res.success) setCarry({ accounts: res.accounts || [], income: res.income || 0, expense: res.expense || 0, count: res.count || 0 });
    else toast.error(res.error || 'Hesaplar yüklenemedi.');
  };

  const resetList = mode === 'keep' ? [] : mode === 'reset' ? (carry?.accounts || []).map((a) => a.id) : [...resetIds];

  const start = async () => {
    setSaving(true);
    const res = await startNewCompanyPageAction(companyId, { name, nextName, resetAccountIds: resetList });
    setSaving(false);
    if (!res.success) return toast.error(res.error || 'Yeni sayfa açılamadı.');
    toast.success(`"${name}" arşivlendi, "${nextName}" açıldı.`);
    onChanged(); setStep('list');
    apply(await listCompanyPagesAction(companyId));
  };

  const openDetail = async (id: string) => {
    setLoadingId(id);
    const res = await getCompanyPageDetailAction(companyId, id);
    setLoadingId(null);
    if (!res.success || !res.data) return toast.error(res.error || 'Sayfa açılamadı.');
    setDetail(res.data); setFilter('all'); setQuery(''); setDeleting(false); setStep('detail');
  };

  // The page that takes over a deleted page's days: the next archived one (list is newest first), else the current.
  const followingName = (id: string) => {
    const i = pages.findIndex((p) => p.id === id);
    return i > 0 ? pages[i - 1].name : (current.name || 'Güncel sayfa');
  };

  const deletePage = async (mode: PageDeleteMode) => {
    if (!detail) return false;
    const next = followingName(detail.id);
    const res = await deleteCompanyPageAction(companyId, detail.id, mode);
    if (!res.success) { toast.error(res.error || 'Sayfa silinemedi.'); return false; }
    toast.success(mode === 'purge' ? `"${detail.name}" ve ${res.deleted ?? 0} işlem silindi.` : `"${detail.name}" silindi. İşlemleri artık "${next}" sayfasında.`);
    setDeleting(false); setDetail(null); setStep('list'); onChanged();
    apply(await listCompanyPagesAction(companyId));
    return true;
  };

  const saveRename = async () => {
    if (!renaming) return;
    const res = await renameCompanyPageAction(companyId, renaming.id, renaming.value);
    if (!res.success) return toast.error(res.error || 'Ad değiştirilemedi.');
    if (detail && detail.id === renaming.id) setDetail({ ...detail, name: renaming.value.trim() });
    setRenaming(null); onChanged();
    apply(await listCompanyPagesAction(companyId));
  };

  const renameBox = (id: string) => (
    <div className="flex gap-2">
      <input autoFocus className={inputClass} value={renaming?.value ?? ''} maxLength={60} onChange={(e) => setRenaming({ id, value: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && saveRename()} />
      <button type="button" onClick={saveRename} aria-label="Adı kaydet" className="min-w-11 rounded-xl bg-[var(--primary)] text-black flex items-center justify-center"><Check size={18} /></button>
    </div>
  );

  let body: React.ReactNode;
  if (step === 'detail' && detail) {
    const q = query.trim().toLocaleLowerCase('tr');
    const txs = detail.transactions.filter((t) => (filter === 'all' || t.type === filter) && (!q || [t.description, t.categoryName, t.accountName].some((v) => v.toLocaleLowerCase('tr').includes(q))));
    const byCat = new Map<string, number>();
    for (const t of detail.transactions) if (t.type === 'expense') byCat.set(t.categoryName, (byCat.get(t.categoryName) || 0) + t.amount);
    const cats = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const maxCat = cats[0]?.[1] || 1;
    body = (
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={() => { setStep('list'); setDetail(null); setDeleting(false); }} className="flex items-center gap-1.5 text-sm text-white/60 hover:text-white"><ArrowLeft size={16} /> Tüm sayfalar</button>
          {canManage && !deleting && (
            <button type="button" onClick={() => setDeleting(true)} className="min-h-9 flex items-center gap-1.5 px-3 rounded-full text-xs font-semibold text-red-300 hover:text-red-200 hover:bg-red-500/10"><Trash2 size={14} /> Sayfayı sil</button>
          )}
        </div>
        <div>
          {renaming?.id === detail.id ? renameBox(detail.id) : (
            <button type="button" disabled={!canManage} onClick={() => setRenaming({ id: detail.id, value: detail.name })} className="flex items-center gap-2 text-left group">
              <h3 className="text-xl font-bold text-white">{detail.name}</h3>{canManage && <Pencil size={14} className="text-white/50 group-hover:text-white" />}
            </button>
          )}
          <p className="mt-1 text-xs text-white/50">{detail.startDay ? fmtDay(detail.startDay) : 'Başlangıç'} – {fmtDay(lastPageDay(detail.endDay))} · Arşiv, sadece görüntüleme{detail.nextName ? ` · Sonraki sayfa: "${detail.nextName}"` : ''}</p>
        </div>
        {deleting && canManage && (
          <DeletePagePanel
            isEn={false}
            pageName={detail.name}
            nextName={followingName(detail.id)}
            recordCount={detail.transactionCount}
            recordsLabel={`${detail.transactionCount} işlem`}
            note="Hesap bakiyeleri değişmez. Silme, şirketteki herkes için geçerli olur."
            onCancel={() => setDeleting(false)}
            onDelete={deletePage}
          />
        )}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-black/25 p-3"><p className="text-[10px] font-bold uppercase text-emerald-400">Gelir</p><p className="truncate text-sm font-bold text-white">{formatMoney(detail.totalIncome)}</p></div>
          <div className="rounded-xl bg-black/25 p-3"><p className="text-[10px] font-bold uppercase text-red-400">Gider</p><p className="truncate text-sm font-bold text-white">{formatMoney(detail.totalExpense)}</p></div>
          <div className="rounded-xl bg-black/25 p-3"><p className="text-[10px] font-bold uppercase text-[var(--primary)]">Net</p><p className="truncate text-sm font-bold text-white">{formatMoney(detail.totalIncome - detail.totalExpense)}</p></div>
        </div>
        {cats.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-white/50">Giderler nereye gitti</p>
            {cats.map(([cat, total]) => (
              <button key={cat} type="button" onClick={() => { setFilter('expense'); setQuery(cat); }} className="flex flex-col gap-1 text-left">
                <div className="flex justify-between gap-2 text-xs"><span className="truncate text-white">{cat}</span><span className="whitespace-nowrap text-white/50">{formatMoney(total)} · %{Math.round((total / (detail.totalExpense || 1)) * 100)}</span></div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/5"><div className="h-full rounded-full bg-red-400/70" style={{ width: `${(total / maxCat) * 100}%` }} /></div>
              </button>
            ))}
          </div>
        )}
        {detail.accounts.length > 0 && (
          <details>
            <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-white/50">Kapanış bakiyeleri ({detail.accounts.length})</summary>
            <div className="mt-2 flex flex-col gap-1.5">
              {detail.accounts.map((a) => (
                <div key={a.accountId} className="flex items-center justify-between gap-2 rounded-xl bg-black/20 p-2.5">
                  <div className="min-w-0"><p className="truncate text-xs font-bold text-white">{a.name}</p><p className="text-[10px] text-white/45">{a.reset ? 'yeni sayfada 0\'dan başladı' : 'yeni sayfaya aktarıldı'}</p></div>
                  <span className="whitespace-nowrap text-xs font-bold text-white">{formatMoney(a.closing)}</span>
                </div>
              ))}
            </div>
          </details>
        )}
        <div className="flex gap-1.5">
          {([['all', 'Tümü'], ['income', 'Gelir'], ['expense', 'Gider']] as const).map(([v, l]) => <button key={v} type="button" onClick={() => setFilter(v)} className={`min-h-9 flex-1 rounded-lg text-xs font-semibold ${filter === v ? 'bg-[var(--primary)] text-black' : 'bg-white/5 text-white'}`}>{l}</button>)}
        </div>
        <div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" /><input className={`${inputClass} pl-9`} placeholder="Açıklama, kategori, hesap ara" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <p className="text-xs font-bold uppercase tracking-wider text-white/50">İşlemler ({txs.length})</p>
        <div className="divide-y divide-white/[0.06]">
          {txs.length === 0 ? <p className="py-6 text-center text-sm text-white/45">Eşleşen işlem yok.</p> : txs.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0"><p className="truncate text-sm text-white">{t.description || t.categoryName}</p><p className="text-[11px] text-white/45">{new Date(t.date).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' })} · {t.categoryName} · {t.accountName}</p></div>
              <span className={`whitespace-nowrap text-sm font-bold ${t.type === 'income' ? 'text-emerald-400' : 'text-red-400'}`}>{t.type === 'income' ? '+' : '-'}{formatMoney(t.amount)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  } else if (step === 'confirm') {
    const accounts = carry?.accounts || [];
    body = (
      <div className="flex flex-col gap-4">
        <button type="button" onClick={() => setStep('list')} className="self-start flex items-center gap-1.5 text-sm text-white/60 hover:text-white"><ArrowLeft size={16} /> Geri</button>
        {carry && <p className="text-xs text-white/55">Kapatılacak sayfa: {current.startDay ? fmtDay(current.startDay) : 'başlangıç'} – {fmtDay(lastPageDay(today))} · {carry.count} işlem · gelir {formatMoney(carry.income)} · gider {formatMoney(carry.expense)}</p>}
        <label className="text-xs text-white/60">Şimdiki sayfa bu adla arşivlensin<input className={`${inputClass} mt-1`} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
        <label className="text-xs text-white/60">Yeni sayfanın adı<input className={`${inputClass} mt-1`} value={nextName} maxLength={60} onChange={(e) => setNextName(e.target.value)} /></label>
        <div className="flex flex-col gap-2">
          <p className="text-xs font-bold uppercase tracking-wider text-white/50">Hesap bakiyeleri</p>
          {([
            ['keep', 'Bakiyeler devam etsin', 'Sadece gelir-gider listesi boş başlar; hesaplar kaldığı bakiyeyle devam eder.'],
            ['reset', 'Her şeyi baştan kur', 'Tüm hesaplar 0\'dan başlar. Şimdiki bakiyeler arşiv sayfasına kaydedilir.'],
            ['custom', 'Kendim seçeyim', 'Hangi hesabın devam edeceğini, hangisinin 0\'dan başlayacağını tek tek seç.'],
          ] as const).map(([id, title, text]) => (
            <button key={id} type="button" onClick={() => setMode(id)} className={`rounded-xl border p-3 text-left ${mode === id ? 'border-[var(--primary)] bg-[var(--primary)]/10' : 'border-white/10 bg-white/[0.02]'}`}>
              <div className="flex items-center gap-2"><span className={`h-4 w-4 shrink-0 rounded-full border-2 ${mode === id ? 'border-[var(--primary)] bg-[var(--primary)]' : 'border-white/30'}`} /><span className="text-sm font-bold text-white">{title}</span></div>
              <p className="mt-1 pl-6 text-[11px] text-white/50">{text}</p>
            </button>
          ))}
        </div>
        {mode === 'custom' && accounts.map((a) => {
          const on = resetIds.has(a.id);
          return (
            <button key={a.id} type="button" onClick={() => { const n = new Set(resetIds); if (on) n.delete(a.id); else n.add(a.id); setResetIds(n); }} className={`flex items-center justify-between gap-3 rounded-xl border p-2.5 text-left ${on ? 'border-amber-400/40 bg-amber-400/10' : 'border-white/5 bg-white/[0.02]'}`}>
              <span className="flex min-w-0 items-center gap-2"><Landmark size={15} className="shrink-0 text-[var(--primary)]" /><span className="min-w-0"><span className="block truncate text-xs font-bold text-white">{a.name}</span><span className="block text-[10px] text-white/45">{formatMoney(a.balance)}</span></span></span>
              <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${on ? 'bg-amber-400 text-black' : 'bg-white/10 text-white'}`}>{on ? '0 olsun' : 'Devam'}</span>
            </button>
          );
        })}
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-5 text-amber-100">
          Düne kadarki tüm şirket işlemleri arşiv sayfasına geçer, hiçbiri silinmez. Bugün yeni sayfanın ilk günü olur. {resetList.length ? `${resetList.length} hesap 0'dan başlar.` : 'Tüm hesaplar kaldığı bakiyeyle devam eder.'} Hesaplar, kategoriler ve ekip aynen kalır.
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setStep('list')} className="min-h-11 flex-1 rounded-xl bg-white/5 font-semibold text-white">Vazgeç</button>
          <button type="button" disabled={saving || !carry || !name.trim() || !nextName.trim()} onClick={start} className="min-h-11 flex-[2] rounded-xl bg-[var(--primary)] font-bold text-black disabled:opacity-40">{saving ? 'Açılıyor…' : 'Arşivle ve yeni sayfa aç'}</button>
        </div>
      </div>
    );
  } else {
    const openedToday = current.startDay === today;
    body = (
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3 rounded-2xl border border-[var(--primary)]/30 bg-[var(--primary)]/5 p-4">
          <BookOpen size={18} className="mt-0.5 shrink-0 text-[var(--primary)]" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--primary)]">Şu an buradasın</p>
            {renaming?.id === 'current' ? renameBox('current') : (
              <div className="flex items-center gap-2">
                <p className="truncate text-lg font-bold text-white">{current.name || 'Güncel sayfa'}</p>
                {canManage && <button type="button" onClick={() => setRenaming({ id: 'current', value: current.name || '' })} aria-label="Güncel sayfanın adını değiştir" className="flex min-h-9 min-w-9 items-center justify-center rounded-full text-white/50 hover:bg-white/10 hover:text-white"><Pencil size={14} /></button>}
              </div>
            )}
            <p className="text-xs text-white/50">{!loaded ? '…' : current.startDay ? `${fmtDay(current.startDay)} tarihinden beri` : 'Şirketin açıldığından beri tüm kayıtlar'}</p>
          </div>
        </div>
        {canManage && (
          <>
            <button type="button" disabled={openedToday} onClick={openConfirm} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--primary)] font-bold text-black disabled:opacity-40"><FilePlus2 size={18} /> Yeni sayfa aç</button>
            {openedToday && <p className="-mt-2 text-center text-[11px] text-white/45">Bugün zaten sayfa açıldı; bir sonraki yarın açılabilir.</p>}
          </>
        )}
        <p className="text-xs font-bold uppercase tracking-wider text-white/50">Arşivlenmiş sayfalar</p>
        {loaded && pages.length === 0 && <p className="py-4 text-center text-sm text-white/45">Henüz arşivlenmiş sayfa yok.</p>}
        {pages.map((p) => (
          <button key={p.id} type="button" disabled={loadingId !== null} onClick={() => openDetail(p.id)} className="flex items-center justify-between gap-3 rounded-xl bg-black/20 p-3.5 text-left hover:bg-white/[0.05] disabled:opacity-60">
            <span className="flex min-w-0 items-center gap-3"><Archive size={18} className="shrink-0 text-white/40" /><span className="min-w-0"><span className="block truncate text-sm font-bold text-white">{p.name}</span><span className="block text-[11px] text-white/45">{p.startDay ? fmtDay(p.startDay) : 'Başlangıç'} – {fmtDay(lastPageDay(p.endDay))} · {p.transactionCount} işlem</span></span></span>
            <span className="shrink-0 text-right"><span className="block whitespace-nowrap text-xs font-bold text-emerald-400">+{formatMoney(p.totalIncome)}</span><span className="block whitespace-nowrap text-xs font-bold text-red-400">-{formatMoney(p.totalExpense)}</span></span>
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[150] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Şirket sayfaları" onClick={onClose}>
      <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-white/10 bg-[#111119] p-5 sm:max-w-xl sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold text-white">Şirket sayfaları</h2><button type="button" onClick={onClose} aria-label="Kapat" className="flex min-h-11 min-w-11 items-center justify-center text-white/60"><X size={18} /></button></div>
        {body}
      </div>
    </div>
  );
}
