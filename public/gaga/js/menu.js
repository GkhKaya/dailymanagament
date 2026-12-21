const $ = (s) => document.querySelector(s);
const tl = new Intl.NumberFormat('tr-TR');
const STORE = 'gaga-fis-v1';

const menuEl = $('#menu');
const tabsEl = $('#tabs');
const tpl = $('#tpl-item');

let itemsById = new Map();
let slip = loadSlip(); // { [itemId]: adet }

function loadSlip() {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
}

function saveSlip() {
  try { localStorage.setItem(STORE, JSON.stringify(slip)); } catch {}
}

function priceNode(price, { out = false } = {}) {
  const p = document.createElement('p');
  p.className = 'item__price';
  if (out) {
    p.innerHTML = '<span class="hand">bitti</span>';
  } else if (price == null) {
    p.innerHTML = '<span class="hand ask">sorunuz</span>';
  } else {
    p.innerHTML = `<span class="tl" aria-hidden="true">₺</span><span class="hand">${tl.format(price)}</span>`;
    p.setAttribute('aria-label', `${tl.format(price)} lira`);
  }
  return p;
}

function displayName(it) {
  return it.portion ? `${it.name} (${it.portion})` : it.name;
}

function renderItem(it) {
  const li = tpl.content.firstElementChild.cloneNode(true);
  li.dataset.id = it._id;
  const out = !it.available;
  li.classList.toggle('is-out', out);

  const name = li.querySelector('.item__name');
  name.textContent = it.name;
  if (it.portion) {
    const tag = document.createElement('span');
    tag.className = 'item__portion';
    tag.textContent = it.portion;
    name.append(tag);
  }

  const meta = [it.detail, it.kcal ? `${it.kcal} kcal` : ''].filter(Boolean).join(' · ');
  li.querySelector('.item__meta').textContent = meta;
  li.querySelector('.item__desc').textContent = it.desc || '';
  li.querySelector('.item__price').replaceWith(priceNode(it.price, { out }));

  const jot = li.querySelector('.jot');
  jot.disabled = out || it.price == null;
  jot.dataset.id = it._id;
  updateJot(jot);
  return li;
}

function updateJot(jot) {
  const it = itemsById.get(jot.dataset.id);
  const n = slip[jot.dataset.id] || 0;
  jot.classList.toggle('is-on', n > 0);
  jot.querySelector('.jot__n').textContent = n || '';
  jot.setAttribute('aria-label', n
    ? `${displayName(it)}: fişte ${n} adet. Bir tane daha ekle`
    : `${displayName(it)} fişime ekle`);
}

// Panelden değişen yazılar ve bağlantılar
function applySettings(s) {
  if (!s) return;
  const digits = s.phone.replace(/\D/g, '');
  const tel = `tel:+${digits.startsWith('0') ? `9${digits}` : digits.startsWith('90') ? digits : `90${digits}`}`;
  for (const el of document.querySelectorAll('[data-set]')) {
    const k = el.dataset.set;
    if (k === 'tel') el.href = tel;
    else if (k === 'maps') { el.href = s.mapsUrl; el.closest('li').hidden = !s.mapsUrl; }
    else if (k === 'insta') { el.href = `https://instagram.com/${s.instagram}`; el.closest('li').hidden = !s.instagram; }
    else if (k === 'instaHandle') el.textContent = `@${s.instagram}`;
    else if (k in s) el.textContent = s[k];
  }
}

function render(data) {
  applySettings(data.settings);
  menuEl.replaceChildren();
  tabsEl.replaceChildren();
  itemsById = new Map();

  const tabLabels = new Set();
  for (const cat of data.categories) {
    if (!cat.items.length) continue;
    for (const it of cat.items) itemsById.set(it._id, it);

    const sec = document.createElement('section');
    sec.className = `cat${cat.signature ? ' cat--signature' : ''}`;
    sec.id = cat.slug;
    sec.setAttribute('aria-labelledby', `${cat.slug}-t`);

    const head = document.createElement('div');
    head.className = 'cat__head';
    const h2 = document.createElement('h2');
    h2.className = 'cat__title';
    h2.id = `${cat.slug}-t`;
    h2.textContent = cat.name;
    head.append(h2);
    if (cat.note) {
      const note = document.createElement('p');
      note.className = 'cat__note';
      note.textContent = cat.note;
      head.append(note);
    }
    sec.append(head);

    // Gruplu kategorilerde (içecekler) grup başlıkları ürün sırasına göre çıkar
    let list;
    let group = null;
    for (const it of cat.items) {
      if (!list || (it.group || '') !== group) {
        group = it.group || '';
        if (group) {
          const g = document.createElement('h3');
          g.className = 'group';
          g.textContent = group;
          sec.append(g);
        }
        list = document.createElement('ul');
        list.className = 'items';
        sec.append(list);
      }
      list.append(renderItem(it));
    }
    menuEl.append(sec);

    // Aynı sekmeyi paylaşan kategoriler üst çubukta tek sekme olur; sekme grubun ilk bölümüne gider
    const label = cat.tab || cat.name;
    sec.dataset.tab = label;
    if (tabLabels.has(label)) continue;
    tabLabels.add(label);
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.className = 'tab';
    a.href = `#${cat.slug}`;
    a.dataset.tab = label;
    a.textContent = label;
    li.append(a);
    tabsEl.append(li);
  }

  // Menüden kalkmış ürünleri fişten düş
  for (const id of Object.keys(slip)) {
    const it = itemsById.get(id);
    if (!it || !it.available || it.price == null) delete slip[id];
  }
  saveSlip();
  renderSlip(false);
  watchSections();

  // Menü sonradan çizildiği için #bölüm bağlantısını elle aç
  const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (target) target.scrollIntoView();

  if (data.updatedAt) {
    const d = new Date(data.updatedAt);
    $('#updated').textContent = `Fiyatlar ${d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' })} tarihinde güncellendi.`;
  }
}

// ---------- sekme takibi ----------

// Etkin sekme: başlığı ekranın üst üçte birini geçmiş son bölümün sekmesi
let sections = [];
let activeId = null;
function watchSections() {
  sections = [...menuEl.querySelectorAll('.cat')];
  activeId = null;
  syncTabs();
}

// Sekmeye dokunulunca o bölüm seçili kalır (kısa bölümlerde alttaki başlık da çizgiyi geçer);
// kişi kendisi kaydırmaya başlayınca takip yeniden konumdan yapılır
let pinnedId = null;
tabsEl.addEventListener('click', (e) => {
  const tab = e.target.closest('.tab');
  if (tab) pinnedId = tab.getAttribute('href').slice(1);
});
for (const ev of ['wheel', 'touchstart', 'keydown']) {
  window.addEventListener(ev, () => { pinnedId = null; }, { passive: true });
}

function syncTabs() {
  const line = window.innerHeight * 0.33;
  let current = sections[0];
  for (const s of sections) if (s.getBoundingClientRect().top <= line) current = s;
  if (pinnedId) current = sections.find((s) => s.id === pinnedId) || current;
  if (!current || current.dataset.tab === activeId) return;
  activeId = current.dataset.tab;
  for (const t of tabsEl.querySelectorAll('.tab')) {
    const on = t.dataset.tab === activeId;
    t.setAttribute('aria-current', on ? 'true' : 'false');
    if (on) {
      const dx = t.getBoundingClientRect().left - tabsEl.getBoundingClientRect().left;
      tabsEl.scrollTo({ left: tabsEl.scrollLeft + dx - 16, behavior: 'smooth' });
    }
  }
}

let ticking = false;
window.addEventListener('scroll', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => { ticking = false; syncTabs(); });
}, { passive: true });

// ---------- fişim ----------

const slipEl = $('#slip');
const slipBody = $('#slip-body');
const slipToggle = $('#slip-toggle');

function slipTotals() {
  let count = 0;
  let sum = 0;
  for (const [id, n] of Object.entries(slip)) {
    const it = itemsById.get(id);
    if (!it) continue;
    count += n;
    sum += n * (it.price || 0);
  }
  return { count, sum };
}

function write(el) {
  el.classList.remove('is-writing');
  void el.offsetWidth;
  el.classList.add('is-writing');
}

function renderSlip(animate = true) {
  const { count, sum } = slipTotals();
  slipEl.hidden = count === 0;
  if (count === 0) setOpen(false);

  $('#slip-count').textContent = `${count} kalem`;
  const total = $('#slip-total');
  total.textContent = `₺${tl.format(sum)}`;
  $('#slip-sum').textContent = `₺${tl.format(sum)}`;
  if (animate) write(total);

  const lines = $('#slip-lines');
  lines.replaceChildren();
  for (const [id, n] of Object.entries(slip)) {
    const it = itemsById.get(id);
    if (!it) continue;
    const li = document.createElement('li');
    li.className = 'line';
    li.innerHTML = `
      <span class="line__name"></span>
      <span class="line__price hand">₺${tl.format(n * it.price)}</span>
      <span class="line__ctl">
        <button type="button" data-act="dec" data-id="${id}"><svg class="icon"><use href="#i-minus"/></svg></button>
        <span class="line__qty hand">${n}</span>
        <button type="button" data-act="inc" data-id="${id}"><svg class="icon"><use href="#i-plus"/></svg></button>
      </span>`;
    const nm = li.querySelector('.line__name');
    nm.textContent = it.name;
    if (it.portion) {
      const small = document.createElement('small');
      small.textContent = it.portion;
      nm.append(' ', small);
    }
    li.querySelector('[data-act=dec]').setAttribute('aria-label', `${displayName(it)} bir azalt`);
    li.querySelector('[data-act=inc]').setAttribute('aria-label', `${displayName(it)} bir artır`);
    lines.append(li);
  }
}

function setOpen(open) {
  slipEl.classList.toggle('is-open', open);
  slipBody.hidden = !open;
  slipToggle.setAttribute('aria-expanded', String(open));
}

function change(id, delta) {
  const n = Math.max(0, (slip[id] || 0) + delta);
  if (n) slip[id] = n; else delete slip[id];
  saveSlip();
  const jot = menuEl.querySelector(`.jot[data-id="${id}"]`);
  if (jot) {
    updateJot(jot);
    if (delta > 0) write(jot.querySelector('.jot__n'));
  }
  renderSlip();
}

menuEl.addEventListener('click', (e) => {
  const jot = e.target.closest('.jot');
  if (jot && !jot.disabled) change(jot.dataset.id, 1);
});

$('#slip-lines').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]');
  if (b) change(b.dataset.id, b.dataset.act === 'inc' ? 1 : -1);
});

slipToggle.addEventListener('click', () => setOpen(slipBody.hidden));

$('#slip-clear').addEventListener('click', () => {
  slip = {};
  saveSlip();
  menuEl.querySelectorAll('.jot').forEach(updateJot);
  renderSlip(false);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !slipBody.hidden) { setOpen(false); slipToggle.focus(); }
});

// ---------- yükle ----------

// Açılış: yanıt gelene kadar çubuk %90'a doğru yavaşlayarak dolar, tavuk da o oranda kızarır.
// Yanıt gelince tamamlanır; tavuk en az yarım tur dönüp tam kızarmış görünmeden perde kalkmaz.
const splash = $('#splash');
const splashBar = splash.querySelector('[role=progressbar]');
const splashStart = performance.now();
let splashPct = 0;

function setSplash(pct) {
  splashPct = pct;
  $('#splash-fill').style.transform = `scaleX(${pct / 100})`;
  splash.style.setProperty('--roast', String(pct / 100));
  splashBar.setAttribute('aria-valuenow', String(Math.round(pct)));
}

const splashTimer = setInterval(() => setSplash(splashPct + (90 - splashPct) * 0.12), 120);

async function hideSplash() {
  if (splash.classList.contains('is-done')) return;
  clearInterval(splashTimer);
  setSplash(100);
  const wait = Math.max(450, 1100 - (performance.now() - splashStart));
  await new Promise((r) => setTimeout(r, wait));
  splash.classList.add('is-done');
  splash.setAttribute('aria-hidden', 'true');
}

async function load() {
  try {
    const res = await fetch('/api/gagatavukqr/menu');
    if (!res.ok) throw new Error(res.statusText);
    render(await res.json());
    hideSplash();
  } catch {
    hideSplash();
    menuEl.innerHTML = '<div class="menu__error"><p>Menü şu an yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin.</p><button type="button">Tekrar dene</button></div>';
    menuEl.querySelector('button').addEventListener('click', () => {
      menuEl.innerHTML = '<p class="menu__loading">Menü yükleniyor…</p>';
      load();
    });
  }
}

load();
