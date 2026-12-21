import Sortable from '/gaga/vendor/sortable.js';

const $ = (s, el = document) => el.querySelector(s);
const tl = new Intl.NumberFormat('tr-TR');

const loginEl = $('#login');
const appEl = $('#app');
const viewEl = $('#view');

const VIEWS = ['urunler', 'kategoriler', 'ayarlar'];
let data = { categories: [], settings: {} };
let view = 'urunler';
const ui = { cat: 'all', q: '' }; // ürün listesinin filtresi, yeniden çizimde korunur

// ---------- yardımcılar ----------

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 && url !== '/api/gagatavukqr/login') {
    showLogin();
    throw new Error(json.error || 'Oturum süresi doldu, tekrar giriş yapın.');
  }
  if (!res.ok) throw new Error(json.error || 'Kaydedilemedi. Bağlantıyı kontrol edip tekrar deneyin.');
  return json;
}

let toastTimer;
function toast(msg, isError = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('is-error', isError);
  t.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-on'), isError ? 4500 : 1800);
}

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}

const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.innerHTML = `<use href="#i-${name}"/>`;
  return svg;
};

const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint ? h('small', {}, hint) : null);
const fullName = (it) => `${it.name}${it.portion ? ` (${it.portion})` : ''}`;
const allItems = () => data.categories.flatMap((c) => c.items);
const tabOf = (c) => c.tab || c.name;
const tabLabels = () => [...new Set(data.categories.map(tabOf))]; // üst çubuktaki sekmeler, sırasıyla

// ---------- oturum ----------

function showLogin() {
  closeDrawer();
  loginEl.hidden = false;
  appEl.hidden = true;
  $('input', loginEl).focus();
}

async function showApp() {
  loginEl.hidden = true;
  appEl.hidden = false;
  await reload();
}

loginEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('button', loginEl);
  btn.disabled = true;
  $('#login-error').textContent = '';
  try {
    await api('POST', '/api/gagatavukqr/login', { password: loginEl.password.value });
    loginEl.reset();
    await showApp();
  } catch (err) {
    $('#login-error').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

$('#logout').addEventListener('click', async () => {
  await api('POST', '/api/gagatavukqr/logout').catch(() => {});
  showLogin();
});

// ---------- sayfalar ----------

async function reload() {
  data = await api('GET', '/api/gagatavukqr/menu');
  render();
}

function render() {
  for (const a of document.querySelectorAll('.side__link[data-view]')) {
    if (a.dataset.view === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  const pages = { urunler: productsPage, kategoriler: categoriesPage, ayarlar: settingsPage };
  viewEl.replaceChildren(pages[view]());
}

window.addEventListener('hashchange', () => {
  const v = location.hash.slice(1);
  closeDrawer();
  if (VIEWS.includes(v) && v !== view) {
    view = v;
    render();
    window.scrollTo(0, 0);
  }
});

function pageHead(title, count, action) {
  return h('div', { class: 'page__head' },
    h('h1', { class: 'page__title' }, title),
    count != null ? h('span', { class: 'page__count' }, count) : null,
    action,
  );
}

// ---------- ürünler ----------

function productsPage() {
  const select = h('select', {
    class: 'select', 'aria-label': 'Kategori',
    onchange: () => { ui.cat = select.value; render(); },
  },
  h('option', { value: 'all' }, 'Tüm kategoriler'),
  data.categories.map((c) => h('option', { value: c._id, selected: ui.cat === c._id }, `${c.name} (${c.items.length})`)));

  const searchInput = h('input', {
    type: 'search', value: ui.q, placeholder: 'Ürün ara (ör. ayran)', 'aria-label': 'Ürün ara',
    oninput: () => { ui.q = searchInput.value; applySearch(page); },
  });

  const cats = ui.cat === 'all' ? data.categories : data.categories.filter((c) => c._id === ui.cat);
  const page = h('div', { class: 'page' },
    pageHead('Ürünler', `${allItems().length} ürün`,
      h('button', { class: 'btn btn--primary', type: 'button', onclick: () => editItem(null) }, icon('plus'), 'Yeni ürün')),
    h('p', { class: 'page__lead' }, 'Fiyatı yazıp başka yere dokunun, kendiliğinden kaydedilir. Sırayı değiştirmek için soldaki tutamaçtan sürükleyin; başka kategoriye de bırakabilirsiniz. Ürünün adına dokunursanız tüm bilgileri açılır.'),
    h('div', { class: 'toolbar' }, select,
      h('label', { class: 'search' }, icon('search'), searchInput)),
    cats.map((c) => itemsBox(c)),
  );
  applySearch(page);
  return page;
}

function itemsBox(cat) {
  const list = h('ul', { class: 'rows', 'data-cat': cat._id }, cat.items.map((it) => itemRow(it)));
  Sortable.create(list, {
    group: 'items',
    handle: '.grip',
    forceFallback: true, // tarayıcının kendi sürükle-bırakı yerine: farede ve dokunmatikte aynı davranır
    animation: 160,
    ghostClass: 'is-ghost',
    chosenClass: 'is-chosen',
    dragClass: 'is-drag',
    onEnd: async (e) => {
      if (e.from === e.to && e.oldIndex === e.newIndex) return;
      const order = (ul) => ({ categoryId: ul.dataset.cat, ids: [...ul.children].map((li) => li.dataset.id) });
      const moved = allItems().find((x) => x._id === e.item.dataset.id);
      const toCat = data.categories.find((c) => c._id === e.to.dataset.cat);
      try {
        await api('POST', '/api/gagatavukqr/items/order', order(e.to));
        if (e.from !== e.to && e.from.children.length) await api('POST', '/api/gagatavukqr/items/order', order(e.from));
        toast(e.from === e.to ? 'Sıra kaydedildi' : `${moved?.name} → ${toCat?.name}`);
      } catch (err) {
        toast(err.message, true);
      }
      await reload();
    },
  });
  return h('section', { class: 'box' },
    h('div', { class: 'box__head' },
      h('h2', { class: 'box__title' }, cat.name),
      h('span', { class: 'box__meta' }, `${cat.items.length} ürün`)),
    list);
}

// Arama varken sıralama kapalı: gizli satırlar arasında sürüklemek sırayı karıştırır
function applySearch(page) {
  const q = ui.q.trim().toLocaleLowerCase('tr');
  page.classList.toggle('sorting-off', Boolean(q));
  for (const box of page.querySelectorAll('.box')) {
    let any = false;
    for (const row of box.querySelectorAll('.row')) {
      const hit = !q || row.dataset.search.includes(q);
      row.classList.toggle('is-hidden', !hit);
      any ||= hit;
    }
    box.hidden = Boolean(q) && !any;
  }
}

function itemRow(it) {
  const meta = [it.detail, it.kcal ? `${it.kcal} kcal` : '', it.group].filter(Boolean).join(' · ');
  const row = h('li', {
    class: `row${it.available ? '' : ' is-out'}`, 'data-id': it._id,
    'data-search': `${it.name} ${it.portion} ${it.group}`.toLocaleLowerCase('tr'),
  },
  h('span', { class: 'grip', title: 'Sürükleyerek taşıyın', 'aria-hidden': 'true' }, icon('grip')),
  h('button', { class: 'row__main', type: 'button', onclick: () => editItem(it), 'aria-label': `${fullName(it)} düzenle` },
    h('span', { class: 'row__name' }, it.name, it.portion ? h('small', {}, ` ${it.portion}`) : null),
    meta || it.desc ? h('span', { class: 'row__sub' }, meta || it.desc) : null),
  priceInput(it),
  availSwitch(it, (on) => row.classList.toggle('is-out', !on)),
  );
  return row;
}

// Satırdaki fiyat: yazınca kısa bir beklemeden sonra kendiliğinden kaydedilir
function priceInput(it) {
  const box = h('label', { class: 'price' });
  const input = h('input', {
    value: it.price ?? '', inputmode: 'numeric', placeholder: 'yok', 'aria-label': `${fullName(it)} fiyatı, lira`,
  });
  box.append(h('span', { class: 'tl', 'aria-hidden': 'true' }, '₺'), input);
  let timer;
  let last = String(it.price ?? '');
  const save = async () => {
    clearTimeout(timer);
    const v = input.value.trim();
    if (v === last) return;
    box.className = 'price is-saving';
    try {
      const r = await api('PATCH', `/api/gagatavukqr/items/${it._id}`, { price: v });
      it.price = r.price;
      last = String(r.price ?? '');
      input.value = last;
      box.className = 'price is-saved';
      toast(`${it.name}: ${r.price == null ? 'fiyat kaldırıldı' : `₺${tl.format(r.price)} kaydedildi`}`);
      setTimeout(() => box.classList.remove('is-saved'), 1500);
    } catch (err) {
      box.className = 'price is-error';
      toast(err.message, true);
    }
  };
  input.addEventListener('input', () => {
    input.value = input.value.replace(/[^\d]/g, '');
    clearTimeout(timer);
    timer = setTimeout(save, 900);
  });
  input.addEventListener('change', save);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
  return box;
}

function availSwitch(it, onChange) {
  const label = h('span', {}, it.available ? 'Satışta' : 'Bitti');
  const input = h('input', {
    type: 'checkbox', checked: it.available, 'aria-label': `${fullName(it)} satışta`,
    onchange: async () => {
      try {
        await api('PATCH', `/api/gagatavukqr/items/${it._id}`, { available: input.checked });
        it.available = input.checked;
        label.textContent = it.available ? 'Satışta' : 'Bitti';
        onChange(it.available);
        toast(`${it.name}: ${it.available ? 'satışta' : 'menüde "bitti" yazacak'}`);
      } catch (err) {
        input.checked = !input.checked;
        toast(err.message, true);
      }
    },
  });
  return h('label', { class: 'switch' }, input, h('span', { class: 'switch__track', 'aria-hidden': 'true' }), label);
}

// Ürün düzenleme / ekleme: yandan açılan panel
function editItem(it) {
  const isNew = !it;
  const startCat = it?.categoryId || (ui.cat !== 'all' ? ui.cat : data.categories[0]?._id);
  const f = {
    name: h('input', { value: it?.name || '', maxlength: 120, required: true }),
    categoryId: h('select', {},
      data.categories.map((c) => h('option', { value: c._id, selected: c._id === startCat }, c.name))),
    price: h('input', { value: it?.price ?? '', inputmode: 'numeric', placeholder: 'boşsa “sorunuz”' }),
    portion: h('input', { value: it?.portion || '', maxlength: 120, placeholder: 'ör. 1,5 porsiyon' }),
    detail: h('input', { value: it?.detail || '', maxlength: 120, placeholder: 'ör. 8 adet · 200 gr' }),
    kcal: h('input', { value: it?.kcal ?? '', inputmode: 'numeric', placeholder: 'ör. 300' }),
    group: h('input', { value: it?.group || '', maxlength: 120, placeholder: 'ör. Gazlı' }),
    desc: h('textarea', { maxlength: 400, placeholder: 'İçerik, garnitür…' }, it?.desc || ''),
    available: h('input', { type: 'checkbox', checked: it ? it.available : true }),
  };
  f.price.addEventListener('input', () => { f.price.value = f.price.value.replace(/[^\d]/g, ''); });

  const body = [
    field('Ürün adı', f.name),
    h('div', { class: 'grid2' },
      field('Kategori', f.categoryId),
      h('label', { class: 'field' }, h('span', {}, 'Fiyat'),
        h('span', { class: 'price' }, h('span', { class: 'tl', 'aria-hidden': 'true' }, '₺'), f.price))),
    h('div', { class: 'grid2' },
      field('Porsiyon', f.portion),
      field('Gramaj / adet', f.detail)),
    h('div', { class: 'grid2' },
      field('Kalori (kcal)', f.kcal),
      field('Alt başlık', f.group, 'İçeceklerde: Gazlı, Sıcak…')),
    field('Açıklama', f.desc),
    h('label', { class: 'switch switch--inline' }, f.available, h('span', { class: 'switch__track', 'aria-hidden': 'true' }), 'Satışta (kapalıysa menüde “bitti” yazar)'),
  ];

  const save = async () => {
    const payload = Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.type === 'checkbox' ? el.checked : el.value]));
    if (isNew) await api('POST', '/api/gagatavukqr/items', payload);
    else await api('PATCH', `/api/gagatavukqr/items/${it._id}`, payload);
    toast(`${payload.name} ${isNew ? 'eklendi' : 'kaydedildi'}`);
  };

  const remove = isNew ? null : async () => {
    if (!confirm(`"${fullName(it)}" menüden silinsin mi? Bu geri alınamaz.`)) return false;
    await api('DELETE', `/api/gagatavukqr/items/${it._id}`);
    toast(`${it.name} silindi`);
    return true;
  };

  openDrawer({ title: isNew ? 'Yeni ürün' : 'Ürünü düzenle', body, save, remove, saveLabel: isNew ? 'Ekle' : 'Kaydet' });
}

// ---------- kategoriler ----------

function categoriesPage() {
  const tabs = h('ol', { class: 'preview__tabs' }, tabLabels().map((t) => h('li', {}, t)));
  const list = h('ul', { class: 'rows' }, data.categories.map((c) => catRow(c)));

  Sortable.create(list, {
    handle: '.grip',
    forceFallback: true, // tarayıcının kendi sürükle-bırakı yerine: farede ve dokunmatikte aynı davranır
    animation: 160,
    ghostClass: 'is-ghost',
    chosenClass: 'is-chosen',
    onEnd: async (e) => {
      if (e.oldIndex === e.newIndex) return;
      try {
        await api('POST', '/api/gagatavukqr/categories/order', { ids: [...list.children].map((li) => li.dataset.id) });
        toast('Sıra kaydedildi, menüde de bu sırayla görünür');
      } catch (err) { toast(err.message, true); }
      await reload();
    },
  });

  return h('div', { class: 'page' },
    pageHead('Kategoriler', `${data.categories.length} kategori`,
      h('button', { class: 'btn btn--primary', type: 'button', onclick: () => editCat(null) }, icon('plus'), 'Yeni kategori')),
    h('p', { class: 'page__lead' }, 'Menüdeki bölümler ve üstteki sekmeler bu sırayla görünür. Tutamaçtan sürükleyerek sıralayın, adına dokunup düzenleyin.'),
    h('div', { class: 'preview' }, h('p', { class: 'preview__label' }, 'Menüde üst çubuk'), tabs),
    h('section', { class: 'box' }, list),
  );
}

function catRow(c) {
  const sub = [c.tab && c.tab !== c.name ? `Üst çubukta: ${c.tab}` : '', c.note].filter(Boolean).join(' · ');
  return h('li', { class: 'row crow', 'data-id': c._id },
    h('span', { class: 'grip', title: 'Sürükleyerek taşıyın', 'aria-hidden': 'true' }, icon('grip')),
    h('button', { class: 'row__main', type: 'button', onclick: () => editCat(c), 'aria-label': `${c.name} kategorisini düzenle` },
      h('span', { class: 'row__name' }, c.name, c.signature ? h('span', { class: 'tag' }, 'İmza') : null),
      sub ? h('span', { class: 'row__sub' }, sub) : null),
    h('span', { class: 'box__meta' }, `${c.items.length} ürün`),
    h('button', { class: 'icon-btn', type: 'button', onclick: () => editCat(c), 'aria-label': `${c.name} düzenle` }, icon('pen')),
  );
}

function editCat(c) {
  const isNew = !c;
  const NEW = '__new';
  const f = {
    name: h('input', { value: c?.name || '', maxlength: 80, required: true, placeholder: 'ör. Salatalar' }),
    tabPick: h('select', {},
      tabLabels().map((t) => h('option', { value: t, selected: c && tabOf(c) === t }, t)),
      h('option', { value: NEW, selected: isNew }, '+ Yeni sekme ekle')),
    tab: h('input', { maxlength: 30, placeholder: 'boşsa kategori adı' }),
    note: h('input', { value: c?.note || '', maxlength: 80, placeholder: 'ör. Sıcak başlangıçlar' }),
  };
  // Yeni sekme seçilince adını yazacak kutu açılır
  const newTab = field('Yeni sekmenin adı', f.tab, 'Uzun başlıklar için kısa ad yazın. Boşsa kategori adı kullanılır.');
  const syncPick = () => { newTab.hidden = f.tabPick.value !== NEW; };
  f.tabPick.addEventListener('change', () => { syncPick(); if (!newTab.hidden) f.tab.focus(); });
  syncPick();
  const body = [
    field('Kategori adı', f.name, 'Menüde bölüm başlığı olarak görünür.'),
    field('Üst çubukta', f.tabPick, 'Mevcut bir sekmeyi seçerseniz kategori o sekmenin altında, onun hemen arkasında görünür.'),
    newTab,
    field('Kısa not', f.note, 'Başlığın yanında küçük turuncu yazı. İsteğe bağlı.'),
    c?.items.length ? h('p', { class: 'drawer__note' }, `Bu kategoride ${c.items.length} ürün var. Silmek için önce ürünleri başka kategoriye taşıyın ya da silin.`) : null,
  ];
  const save = async () => {
    const tab = f.tabPick.value === NEW ? f.tab.value.trim() : f.tabPick.value;
    const payload = { name: f.name.value, tab, note: f.note.value };
    if (isNew) await api('POST', '/api/gagatavukqr/categories', payload);
    else await api('PATCH', `/api/gagatavukqr/categories/${c._id}`, payload);
    toast(`${payload.name} ${isNew ? 'eklendi' : 'kaydedildi'}`);
  };
  const remove = isNew || c.items.length ? null : async () => {
    if (!confirm(`"${c.name}" kategorisi silinsin mi?`)) return false;
    await api('DELETE', `/api/gagatavukqr/categories/${c._id}`);
    toast(`${c.name} silindi`);
    return true;
  };
  openDrawer({ title: isNew ? 'Yeni kategori' : 'Kategoriyi düzenle', body, save, remove, saveLabel: isNew ? 'Ekle' : 'Kaydet' });
}

// ---------- site ayarları ----------

const settingFields = [
  ['Üst bant', [
    ['tagline', 'Slogan satırı', 'Logonun altındaki tek satır.'],
  ]],
  ['İletişim', [
    ['phone', 'Telefon', '“Ara” düğmesi bu numarayı arar.'],
    ['phoneNote', 'Telefon açıklaması'],
    ['mapsUrl', 'Yol tarifi bağlantısı', 'Google Haritalar’da işletmeyi açıp “Paylaş → Bağlantıyı kopyala” ile alın. Boşsa gizlenir.'],
    ['mapsNote', 'Yol tarifi açıklaması'],
    ['instagram', 'Instagram kullanıcı adı', '@ olmadan. Boşsa gizlenir.'],
  ]],
  ['Sayfa sonu', [
    ['signoff', 'El yazısı kapanış'],
    ['signoffNote', 'Kapanış cümlesi'],
    ['slipNote', 'Fiş notu', 'Müşterinin “Fişim” listesinin altında yazar.'],
  ]],
];

function settingsPage() {
  const s = data.settings;
  const inputs = {};
  const form = h('form', {
    class: 'page',
    onsubmit: async (e) => {
      e.preventDefault();
      const btn = $('button[type=submit]', form);
      btn.disabled = true;
      try {
        await api('PATCH', '/api/gagatavukqr/settings', Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value])));
        toast('Site ayarları kaydedildi');
        await reload();
      } catch (err) {
        toast(err.message, true);
        btn.disabled = false;
      }
    },
  },
  pageHead('Site ayarları'),
  h('p', { class: 'page__lead' }, 'Menü sayfasındaki iletişim bilgileri ve yazılar. Kaydedince menüde hemen görünür.'),
  settingFields.map(([title, rows]) => h('section', { class: 'box' },
    h('div', { class: 'box__head' }, h('h2', { class: 'box__title' }, title)),
    h('div', { class: 'form-box' }, rows.map(([k, label, hint]) => {
      inputs[k] = h('input', { name: k, value: s[k] ?? '', maxlength: 200 });
      return field(label, inputs[k], hint);
    })))),
  h('div', { class: 'savebar' },
    h('a', { class: 'btn btn--quiet', href: '/', target: '_blank', rel: 'noopener' }, 'Menüde bak ', icon('ext')),
    h('button', { class: 'btn btn--primary', type: 'submit' }, 'Kaydet')),
  );
  return form;
}

// ---------- yandan açılan panel ----------

const drawer = $('#drawer');
const drawerForm = $('#drawer-form');
let lastFocus = null;

function openDrawer({ title, body, save, remove, saveLabel }) {
  lastFocus = document.activeElement;
  $('#drawer-title').textContent = title;
  drawerForm.replaceChildren(...body.filter(Boolean));
  const saveBtn = h('button', { class: 'btn btn--primary', type: 'submit', form: 'drawer-form' }, saveLabel);
  drawerForm.onsubmit = async (e) => {
    e.preventDefault();
    saveBtn.disabled = true;
    try {
      await save();
      closeDrawer();
      await reload();
    } catch (err) {
      toast(err.message, true);
      saveBtn.disabled = false;
    }
  };
  $('#drawer-foot').replaceChildren(...[
    remove ? h('button', {
      class: 'btn btn--danger', type: 'button',
      onclick: async () => {
        try {
          if (await remove()) { closeDrawer(); await reload(); }
        } catch (err) { toast(err.message, true); }
      },
    }, icon('trash'), 'Sil') : null,
    h('button', { class: 'btn btn--quiet', type: 'button', onclick: closeDrawer, style: remove ? null : 'margin-left:auto' }, 'Vazgeç'),
    saveBtn,
  ].filter(Boolean));
  drawer.hidden = false;
  document.body.style.overflow = 'hidden';
  $('input, select, textarea', drawerForm)?.focus();
}

function closeDrawer() {
  if (drawer.hidden) return;
  drawer.hidden = true;
  document.body.style.overflow = '';
  lastFocus?.focus?.();
}

drawer.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeDrawer(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });

// ---------- başlat ----------

const start = location.hash.slice(1);
if (VIEWS.includes(start)) view = start;
const { authed } = await api('GET', '/api/gagatavukqr/session');
if (authed) showApp(); else showLogin();
