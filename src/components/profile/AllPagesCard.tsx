'use client';

import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useRouter } from 'next/navigation';
import { BookOpen, CalendarClock, CreditCard, Dumbbell, Flame, HeartPulse, Repeat, Scale, Utensils, Wallet } from 'lucide-react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { formatCurrency } from '@/lib/i18n';
import { accountTypeLabel } from '@/lib/account-labels';
import { trDay } from '@/lib/weekly-summary';
import { sentence, suggestPageNames } from '@/lib/page-names';
import { trSinceDay } from '@/lib/tr-suffix';
import { getCarryOverOptionsAction, listFinancePeriodsAction, startNewFinancePeriodAction, type CarryOverOptions } from '@/actions/finance-periods';
import { getHealthCarryOverAction, listHealthPeriodsAction, startNewHealthPeriodAction, type HealthCarryOver, type HealthChoices } from '@/actions/health-periods';

type Mode = 'keep' | 'reset' | 'custom';
type Current = { name: string | null; since: string | null };

const KEEP_HEALTH: HealthChoices = { goals: 'keep', calorieGoal: 'keep', workout: 'keep', savedFoods: 'keep' };
const RESET_HEALTH: HealthChoices = { goals: 'reset', calorieGoal: 'reset', workout: 'clear', savedFoods: 'clear' };
const inputClass = "w-full bg-[rgba(255,255,255,0.03)] border border-[rgba(255,255,255,0.1)] rounded-xl py-3 px-4 text-sm text-white focus:outline-none focus:border-[var(--inverse-primary)]";

/**
 * One place to open a new page (e.g. "2027") for the wallet and health together, choosing for each what
 * carries over. Company pages are shared with a team, so they stay on the company screen.
 */
export function AllPagesCard({ isEn = false, locale, isAbroad }: { isEn?: boolean; locale: string; isAbroad: boolean }) {
  const router = useRouter();
  const fmt = (v: number) => formatCurrency(v, locale, isAbroad);
  const loc = isEn ? 'en-GB' : 'tr-TR';
  const fmtDate = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00Z` : d).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' });
  const today = trDay(new Date());

  const [finance, setFinance] = useState<Current | null>(null);
  const [health, setHealth] = useState<Current | null>(null);
  const [open, setOpen] = useState(false);

  const [name, setName] = useState('');
  const [nextName, setNextName] = useState('');
  const [doFinance, setDoFinance] = useState(true);
  const [doHealth, setDoHealth] = useState(true);
  const [fMode, setFMode] = useState<Mode>('keep');
  const [hMode, setHMode] = useState<Mode>('keep');
  const [fOptions, setFOptions] = useState<CarryOverOptions | null>(null);
  const [hCarry, setHCarry] = useState<HealthCarryOver | null>(null);
  const [resetIds, setResetIds] = useState<Set<string>>(new Set());
  const [stopSubs, setStopSubs] = useState<Set<string>>(new Set());
  const [stopPlans, setStopPlans] = useState<Set<string>>(new Set());
  const [hCustom, setHCustom] = useState<HealthChoices>(KEEP_HEALTH);
  const [saving, setSaving] = useState(false);

  const loadCurrent = React.useCallback(async () => {
    const [f, h] = await Promise.all([listFinancePeriodsAction(), listHealthPeriodsAction()]);
    if (f.success) setFinance({ name: f.currentName, since: f.currentStartedAt });
    if (h.success) setHealth({ name: h.currentName, since: h.currentStartDay });
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listFinancePeriodsAction(), listHealthPeriodsAction()]).then(([f, h]) => {
      if (cancelled) return;
      if (f.success) setFinance({ name: f.currentName, since: f.currentStartedAt });
      if (h.success) setHealth({ name: h.currentName, since: h.currentStartDay });
    });
    return () => { cancelled = true; };
  }, []);

  const healthOpenedToday = health?.since === today;

  const start = async () => {
    const names = suggestPageNames(today, isEn);
    // Archive under the name the current pages already carry (e.g. "2026"), else the suggestion.
    setName(finance?.name || health?.name || names.closing);
    setNextName(names.next);
    setDoFinance(true); setDoHealth(!healthOpenedToday);
    setFMode('keep'); setHMode('keep');
    setResetIds(new Set()); setStopSubs(new Set()); setStopPlans(new Set()); setHCustom(KEEP_HEALTH);
    setFOptions(null); setHCarry(null);
    setOpen(true);
    const [f, h] = await Promise.all([getCarryOverOptionsAction(), getHealthCarryOverAction()]);
    if (f.success && f.data) setFOptions(f.data);
    if (h.success && h.data) setHCarry(h.data);
  };

  const financePlan = () => {
    if (fMode === 'keep') return { reset: [] as string[], subs: [] as string[], plans: [] as string[] };
    if (fMode === 'reset') return { reset: (fOptions?.accounts ?? []).map((a) => a.id), subs: (fOptions?.subscriptions ?? []).map((s) => s.id), plans: (fOptions?.installments ?? []).map((p) => p.id) };
    return { reset: [...resetIds], subs: [...stopSubs], plans: [...stopPlans] };
  };
  const healthChoices = hMode === 'keep' ? KEEP_HEALTH : hMode === 'reset' ? RESET_HEALTH : hCustom;

  const confirmAll = async () => {
    setSaving(true);
    const done: string[] = [];
    const failed: string[] = [];
    let walletReset = false;
    let goalsReset = false;
    if (doHealth) {
      // Health first: it is the one that can refuse (one page per day), so nothing is half-done on the wallet side.
      const r = await startNewHealthPeriodAction({ name, nextName, choices: healthChoices });
      if (r.success) { done.push(isEn ? 'Health' : 'Sağlık'); goalsReset = healthChoices.goals === 'reset' || healthChoices.calorieGoal === 'reset'; } else failed.push(`${isEn ? 'Health' : 'Sağlık'}: ${r.error}`);
    }
    if (doFinance) {
      const p = financePlan();
      const r = await startNewFinancePeriodAction({ name, nextName, resetAccountIds: p.reset, stopSubscriptionIds: p.subs, stopInstallmentIds: p.plans });
      if (r.success) { done.push(isEn ? 'Wallet' : 'Cüzdan'); walletReset = (r.resetCount ?? 0) > 0; } else failed.push(`${isEn ? 'Wallet' : 'Cüzdan'}: ${r.error}`);
    }
    setSaving(false);
    if (done.length) toast.success(isEn ? `"${nextName}" opened for ${done.join(' and ')}.` : `${done.join(' ve ')} için "${nextName}" açıldı.`);
    failed.forEach((f) => toast.error(f));
    if (!failed.length) setOpen(false);
    // Accounts were reset: go straight to the dashboard, where the new page asks for its balances.
    // Goals reset: enter them first; the dashboard then asks for the wallet balances if those were reset too.
    if (goalsReset) { router.push('/onboarding?step=health&page=new'); return; }
    if (walletReset) { router.push('/dashboard#overview'); return; }
    await loadCurrent();
  };

  const modePicker = (mode: Mode, setMode: (m: Mode) => void, texts: [string, string, string]) => (
    <div className="grid grid-cols-3 gap-1.5">
      {(['keep', 'reset', 'custom'] as const).map((m, i) => (
        <button key={m} type="button" onClick={() => setMode(m)} className={`min-h-10 px-2 rounded-lg text-[11px] font-semibold leading-4 cursor-pointer ${mode === m ? (m === 'reset' ? 'bg-amber-400 text-black' : 'bg-[var(--primary)] text-black') : 'bg-white/5 text-white hover:bg-white/10'}`}>{texts[i]}</button>
      ))}
    </div>
  );

  const toggleRow = (key: string, on: boolean, onClick: () => void, icon: React.ReactNode, title: string, sub: string, onLabel: string, offLabel: string) => (
    <button key={key} type="button" onClick={onClick} className={`w-full flex items-center justify-between gap-3 p-2.5 rounded-xl border text-left cursor-pointer ${on ? 'border-amber-400/40 bg-amber-400/10' : 'border-white/5 bg-white/[0.02] hover:bg-white/[0.05]'}`}>
      <span className="flex items-center gap-2.5 min-w-0">{icon}<span className="min-w-0"><span className="block text-xs font-bold text-white truncate">{title}</span><span className="block text-[10px] text-[var(--on-surface-variant)] truncate">{sub}</span></span></span>
      <span className={`shrink-0 text-[10px] font-bold px-2 py-1 rounded-full ${on ? 'bg-amber-400 text-black' : 'bg-white/10 text-white'}`}>{on ? onLabel : offLabel}</span>
    </button>
  );
  const flip = (set: Set<string>, setter: (s: Set<string>) => void, id: string) => { const n = new Set(set); if (n.has(id)) n.delete(id); else n.add(id); setter(n); };

  const healthRow = <K extends keyof HealthChoices>(key: K, icon: React.ReactNode, title: string, values: { v: HealthChoices[K]; label: string }[]) => (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-center gap-1.5 text-xs font-bold text-white">{icon}{title}</span>
      <div className="flex gap-1.5">
        {values.map((o) => (
          <button key={o.v} type="button" onClick={() => setHCustom({ ...hCustom, [key]: o.v })} className={`flex-1 min-h-9 px-2 rounded-lg text-[11px] font-medium cursor-pointer ${hCustom[key] === o.v ? (o.v === 'keep' ? 'bg-[var(--primary)] text-black' : 'bg-amber-400 text-black') : 'bg-white/5 text-white hover:bg-white/10'}`}>{o.label}</button>
        ))}
      </div>
    </div>
  );

  const fp = financePlan();
  const g = hCarry?.goals;

  return (
    <div className="bg-[var(--surface-container-low)] border border-[var(--outline)] rounded-xl p-6 shadow-xl flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-[#8ec13b]/10 border border-[#8ec13b]/30 flex items-center justify-center text-[#8ec13b]"><BookOpen size={18} /></div>
        <div>
          <h3 className="text-lg font-bold text-white">{isEn ? 'Pages' : 'Sayfalar'}</h3>
          <p className="text-xs text-[var(--on-surface-variant)]">{isEn ? 'Start a new page (e.g. a new year) for wallet and health at once.' : 'Cüzdan ve sağlık için tek seferde yeni sayfa aç (örneğin yeni yıl).'}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {[
          { icon: <Wallet size={15} className="text-[var(--primary)]" />, label: isEn ? 'Wallet' : 'Cüzdan', cur: finance },
          { icon: <HeartPulse size={15} className="text-[var(--primary)]" />, label: isEn ? 'Health' : 'Sağlık', cur: health },
        ].map((row) => (
          <div key={row.label} className="rounded-xl border border-white/5 bg-white/[0.02] p-3 flex items-center gap-2.5 min-w-0">
            {row.icon}
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-wider text-[var(--on-surface-variant)]">{row.label}</p>
              <p className="text-sm font-bold text-white truncate">{row.cur ? (row.cur.name || (isEn ? 'Current page' : 'Güncel sayfa')) : '…'}</p>
              {row.cur?.since && <p className="text-[10px] text-[var(--on-surface-variant)]">{isEn ? `since ${fmtDate(row.cur.since)}` : trSinceDay(row.cur.since.length === 10 ? row.cur.since : trDay(new Date(row.cur.since)))}</p>}
            </div>
          </div>
        ))}
      </div>

      <button type="button" onClick={start} className="flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[var(--primary)] text-black font-bold text-sm cursor-pointer">
        <BookOpen size={16} /> {isEn ? 'Open a new page for everything' : 'Hepsi için yeni sayfa aç'}
      </button>
      <p className="text-[11px] text-[var(--on-surface-variant)] -mt-2">{isEn ? 'Company pages are shared with your team, so they are opened from the company screen.' : 'Şirket sayfaları ekiple ortak olduğu için şirket ekranından açılır.'}</p>

      <BottomSheet isOpen={open} onClose={() => !saving && setOpen(false)} title={isEn ? 'New page' : 'Yeni sayfa'}>
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 gap-3">
            <label className="flex flex-col gap-1.5 text-[11px] uppercase tracking-wider text-[var(--on-surface-variant)]">{isEn ? 'Archive the current pages as' : 'Şimdiki sayfalar bu adla arşivlensin'}<input className={inputClass} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
            <label className="flex flex-col gap-1.5 text-[11px] uppercase tracking-wider text-[var(--on-surface-variant)]">{isEn ? 'Name of the new page' : 'Yeni sayfanın adı'}<input className={inputClass} value={nextName} maxLength={60} onChange={(e) => setNextName(e.target.value)} /></label>
          </div>

          {/* Wallet */}
          <section className={`rounded-2xl border p-4 flex flex-col gap-3 ${doFinance ? 'border-[var(--primary)]/30' : 'border-white/10 opacity-60'}`}>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="flex items-center gap-2 text-sm font-bold text-white"><Wallet size={16} className="text-[var(--primary)]" />{isEn ? 'Wallet' : 'Cüzdan'}</span>
              <input type="checkbox" checked={doFinance} onChange={(e) => setDoFinance(e.target.checked)} className="w-5 h-5 accent-[#8ec13b]" />
            </label>
            {doFinance && (
              <>
                {modePicker(fMode, setFMode, isEn ? ['Keep balances', 'Start from scratch', 'Let me choose'] : ['Bakiyeler devam', 'Baştan kur', 'Kendim seçeyim'])}
                <p className="text-[11px] text-[var(--on-surface-variant)]">
                  {fMode === 'keep' ? (isEn ? 'Only the income/expense list starts empty.' : 'Sadece gelir-gider listesi boş başlar; bakiyeler, kart borçları, abonelik ve taksitler kalır.')
                    : fMode === 'reset' ? (isEn ? 'All balances and card debts become 0; subscriptions and installments stop.' : 'Tüm bakiyeler ve kart borçları 0 olur, abonelik ve taksitler durur.')
                      : (isEn ? 'Pick per account, subscription and installment.' : 'Hesap, abonelik ve taksit için tek tek seç.')}
                </p>
                {fMode === 'custom' && (!fOptions ? <div className="py-3 flex justify-center"><LoadingSpinner /></div> : (
                  <div className="flex flex-col gap-2">
                    {fOptions.accounts.map((a) => toggleRow(`a-${a.id}`, resetIds.has(a.id), () => flip(resetIds, setResetIds, a.id),
                      a.isCard ? <CreditCard size={15} className="text-[var(--primary)] shrink-0" /> : <Wallet size={15} className="text-[var(--primary)] shrink-0" />,
                      a.name, `${accountTypeLabel(a.type, isEn)} · ${a.isCard ? `${isEn ? 'debt' : 'borç'} ${fmt(a.amount)}` : fmt(a.amount)}`,
                      isEn ? 'Reset to 0' : '0 olsun', isEn ? 'Keep' : 'Devam'))}
                    {fOptions.subscriptions.map((s) => toggleRow(`s-${s.id}`, stopSubs.has(s.id), () => flip(stopSubs, setStopSubs, s.id),
                      <Repeat size={15} className="text-[var(--primary)] shrink-0" />, s.name, `${isEn ? 'subscription' : 'abonelik'} · ${fmt(s.amount)}`,
                      isEn ? 'Stop' : 'Dursun', isEn ? 'Keep' : 'Devam'))}
                    {fOptions.installments.map((p) => toggleRow(`p-${p.id}`, stopPlans.has(p.id), () => flip(stopPlans, setStopPlans, p.id),
                      <CalendarClock size={15} className="text-[var(--primary)] shrink-0" />, p.name, `${isEn ? 'installment' : 'taksit'} ${p.detail} · ${isEn ? 'left' : 'kalan'} ${fmt(p.amount)}`,
                      isEn ? 'Stop' : 'Dursun', isEn ? 'Keep' : 'Devam'))}
                  </div>
                ))}
              </>
            )}
          </section>

          {/* Health */}
          <section className={`rounded-2xl border p-4 flex flex-col gap-3 ${doHealth ? 'border-[var(--primary)]/30' : 'border-white/10 opacity-60'}`}>
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="flex items-center gap-2 text-sm font-bold text-white"><HeartPulse size={16} className="text-[var(--primary)]" />{isEn ? 'Health' : 'Sağlık'}</span>
              <input type="checkbox" disabled={healthOpenedToday} checked={doHealth} onChange={(e) => setDoHealth(e.target.checked)} className="w-5 h-5 accent-[#8ec13b]" />
            </label>
            {healthOpenedToday && <p className="text-[11px] text-[var(--on-surface-variant)]">{isEn ? 'A health page was already opened today.' : 'Bugün zaten sağlık sayfası açıldı; sağlık bu sefer atlanır.'}</p>}
            {doHealth && (
              <>
                {modePicker(hMode, setHMode, isEn ? ['Keep everything', 'Start from scratch', 'Let me choose'] : ['Her şey devam', 'Baştan kur', 'Kendim seçeyim'])}
                <p className="text-[11px] text-[var(--on-surface-variant)]">
                  {hMode === 'keep' ? (isEn ? 'Only the history starts fresh; goals, program and saved foods stay.' : 'Sadece geçmiş arşive gider; hedefler, program ve kayıtlı yemekler kalır.')
                    : hMode === 'reset' ? (isEn ? 'Goals cleared, program emptied, saved foods removed. All restorable from the archive.' : 'Hedefler silinir, program boşalır, kayıtlı yemekler kaldırılır. Hepsi arşivden geri yüklenebilir.')
                      : (isEn ? 'Choose each item below.' : 'Aşağıda tek tek seç.')}
                </p>
                {hMode === 'custom' && (!hCarry ? <div className="py-3 flex justify-center"><LoadingSpinner /></div> : (
                  <div className="flex flex-col gap-3">
                    {healthRow('goals', <Scale size={14} className="text-[var(--primary)]" />, `${isEn ? 'Weight goal' : 'Kilo hedefi'}${g?.targetWeight ? ` · ${g.targetWeight} kg` : ''}`, [{ v: 'keep', label: isEn ? 'Keep' : 'Devam' }, { v: 'reset', label: isEn ? 'Clear' : 'Sil' }])}
                    {healthRow('calorieGoal', <Flame size={14} className="text-[var(--primary)]" />, `${isEn ? 'Calorie goal' : 'Kalori hedefi'}${g?.calorieGoal ? ` · ${g.calorieGoal} kcal` : ''}`, [{ v: 'keep', label: isEn ? 'Keep' : 'Devam' }, { v: 'reset', label: isEn ? 'Automatic' : 'Otomatik' }])}
                    {healthRow('workout', <Dumbbell size={14} className="text-[var(--primary)]" />, `${isEn ? 'Workout program' : 'Antrenman programı'} · ${hCarry.workout.days} ${isEn ? 'days' : 'gün'}`, [{ v: 'keep', label: isEn ? 'Keep' : 'Aynen' }, { v: 'progress', label: isEn ? 'Untick sets' : 'Setleri sıfırla' }, { v: 'clear', label: isEn ? 'Empty' : 'Boşalt' }])}
                    {healthRow('savedFoods', <Utensils size={14} className="text-[var(--primary)]" />, `${isEn ? 'Saved foods' : 'Kayıtlı yemekler'} · ${hCarry.savedFoods}`, [{ v: 'keep', label: isEn ? 'Keep' : 'Devam' }, { v: 'clear', label: isEn ? 'Clear' : 'Temizle' }])}
                  </div>
                ))}
              </>
            )}
          </section>

          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-5 text-amber-100">
            <p className="font-bold mb-1 text-sm">{isEn ? 'Summary' : 'Özet'}</p>
            <ul className="list-disc pl-5 space-y-0.5">
              {doFinance && <li>{isEn ? `Wallet: records so far are archived as "${name}". ${fp.reset.length} account(s) reset, ${fp.subs.length} subscription(s) and ${fp.plans.length} installment(s) stop.` : `Cüzdan: bugüne kadarki kayıtlar "${name}" olarak arşivlenir. ${fp.reset.length} hesap sıfırlanır, ${fp.subs.length} abonelik ve ${fp.plans.length} taksit durur.`}</li>}
              {doHealth && <li>{isEn ? `Health: days up to yesterday are archived as "${name}".` : `Sağlık: düne kadarki günler "${name}" olarak arşivlenir.`} {sentence([
                healthChoices.goals === 'reset' ? (isEn ? 'weight goal cleared' : 'kilo hedefi silinir') : null,
                healthChoices.calorieGoal === 'reset' ? (isEn ? 'calorie goal automatic' : 'kalori hedefi otomatiğe döner') : null,
                healthChoices.workout === 'clear' ? (isEn ? 'program emptied' : 'program boşalır') : healthChoices.workout === 'progress' ? (isEn ? 'sets unticked' : 'setler sıfırlanır') : null,
                healthChoices.savedFoods === 'clear' ? (isEn ? 'saved foods cleared' : 'kayıtlı yemekler temizlenir') : null,
              ], isEn ? 'en' : 'tr') || (isEn ? 'Everything else stays' : 'Geri kalan her şey kalır')}.</li>}
              <li>{isEn ? 'Nothing is deleted; archived pages can be opened any time.' : 'Hiçbir kayıt silinmez; arşiv sayfaları her zaman açılabilir.'}</li>
            </ul>
          </div>

          <div className="flex gap-3">
            <button type="button" disabled={saving} onClick={() => setOpen(false)} className="flex-1 py-3 rounded-xl bg-white/5 hover:bg-white/10 text-white font-medium cursor-pointer">{isEn ? 'Cancel' : 'Vazgeç'}</button>
            <button type="button" disabled={saving || !name.trim() || !nextName.trim() || (!doFinance && !doHealth) || (doFinance && fMode !== 'keep' && !fOptions) || (doHealth && !hCarry)} onClick={confirmAll} className="flex-[2] py-3 rounded-xl bg-[var(--primary)] text-black font-bold flex items-center justify-center cursor-pointer disabled:opacity-50">
              {saving ? <LoadingSpinner size="sm" /> : (isEn ? 'Archive and open' : 'Arşivle ve aç')}
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
