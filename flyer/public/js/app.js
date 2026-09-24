// ─────────────────────────────────────────────────────────────────────────────
// app.js — Studio de flyers BantuCrea : édition du contenu, bascule des 6 thèmes,
// persistance locale et exports (impression PDF, PNG 300 dpi, HTML autonome, JSON).
// ─────────────────────────────────────────────────────────────────────────────
import { THEMES, DEFAULT_THEME, getTheme, patternColors } from './themes.js';
import { PATTERNS, friezeTile, svgUrl } from './patterns.js';
import { DEFAULT_CONTENT, FIELDS, ICON_KEYS, iconSvg } from './content.js';

const STORAGE_KEY = 'bantucrea-flyer-studio-v1';
const FONTS_HREF = 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700&family=Cinzel:wght@600;700&family=Fraunces:ital,opsz,wght@0,9..144,600;0,9..144,700;1,9..144,600&family=Montserrat:wght@400;500;600;700;800&family=Playfair+Display:ital,wght@0,600;0,700;0,800;1,600&family=Space+Grotesk:wght@500;700&display=swap';

const $ = (id) => document.getElementById(id);

const PAGES = {
  a4: { w: '210mm', h: '297mm', mm: [210, 297], label: 'A4' },
  square: { w: '210mm', h: '210mm', mm: [210, 210], label: 'carré' },
};

const ICON_LABELS = {
  spark: 'Étincelle', heart: 'Cœur', star: 'Étoile', moon: 'Lune', group: 'Groupe',
  leaf: 'Feuille', sun: 'Soleil', lotus: 'Lotus', candle: 'Bougie', hands: 'Mains',
  feather: 'Plume', arrow: 'Flèche',
};

const state = {
  themeId: DEFAULT_THEME,
  content: structuredClone(DEFAULT_CONTENT),
  ndopBg: false,
  format: 'a4',
  patternScale: null,
  patternOpacity: null,
  zoom: 0.52,
};

/** CSS de la maquette, récupéré une fois pour les exports PNG / HTML. */
let FLYER_CSS = '';
try {
  const res = await fetch('styles/flyer.css');
  FLYER_CSS = await res.text();
} catch {
  FLYER_CSS = '';
}

// ── Persistance ──────────────────────────────────────────────────────────────
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* ignoré */ }
  }, 250);
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved.themeId) state.themeId = saved.themeId;
    if (saved.format) state.format = saved.format;
    if (typeof saved.ndopBg === 'boolean') state.ndopBg = saved.ndopBg;
    if (typeof saved.zoom === 'number') state.zoom = saved.zoom;
    if (typeof saved.patternScale === 'number') state.patternScale = saved.patternScale;
    if (typeof saved.patternOpacity === 'number') state.patternOpacity = saved.patternOpacity;
    if (saved.content) state.content = { ...structuredClone(DEFAULT_CONTENT), ...saved.content };
    if (!Array.isArray(state.content.services) || !state.content.services.length) {
      state.content.services = structuredClone(DEFAULT_CONTENT.services);
    }
  } catch { /* état corrompu → on garde les valeurs par défaut */ }
}

// ── Utilitaires ──────────────────────────────────────────────────────────────
const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function status(msg, isError = false) {
  const el = $('status');
  el.textContent = msg;
  el.style.color = isError ? '#f87171' : '#64748b';
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ── Emblème (logo) généré par thème ──────────────────────────────────────────
function emblemSvg(theme) {
  const shapes = {
    ndop: '<rect x="15" y="15" width="18" height="18" transform="rotate(45 24 24)" fill="var(--accent)" stroke="var(--accent)" stroke-width="1.5"/><circle cx="24" cy="24" r="3.4" fill="var(--bg)"/>',
    terre: '<path d="M14 26 l7 -8 l7 8 l7 -8" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linejoin="round"/><path d="M14 32 l7 -8 l7 8 l7 -8" fill="none" stroke="var(--accent-2)" stroke-width="2" stroke-linejoin="round"/>',
    asante: '<rect x="16" y="16" width="16" height="16" transform="rotate(45 24 24)" fill="none" stroke="var(--accent)" stroke-width="1.6"/><rect x="21" y="21" width="6" height="6" transform="rotate(45 24 24)" fill="var(--accent)"/>',
    savane: '<path d="M32 16c0 9-5 14-13 14h-3c0-9 5-14 13-14Z" fill="var(--accent)"/><path d="M17 30c4-5 8-8 13-9.5" stroke="var(--bg)" stroke-width="1.6" fill="none"/>',
    horizon: '<rect x="16" y="20" width="16" height="3" rx="1.5" fill="var(--accent)"/><rect x="16" y="26" width="10" height="3" rx="1.5" fill="var(--accent-2)"/>',
    astrale: '<circle cx="26" cy="22" r="9" fill="var(--accent)"/><circle cx="21" cy="19" r="8" fill="var(--bg)"/><circle cx="31" cy="30" r="1.8" fill="var(--accent-2)"/>',
  };
  return `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <circle cx="24" cy="24" r="22.5" stroke="var(--accent)" stroke-width="1.4" opacity=".9"/>
    <circle cx="24" cy="24" r="17.5" stroke="var(--accent-2)" stroke-width="1" stroke-dasharray="3 4" opacity=".8"/>
    ${shapes[theme.id] || shapes.ndop}
  </svg>`;
}

// ── Rendu de la maquette ─────────────────────────────────────────────────────
function flyerMarkup(c, theme) {
  const cards = c.services.map((s) => `
      <article class="fy-card">
        <div class="fy-icon">${iconSvg(s.icon)}</div>
        <div>
          <h3>${esc(s.title)}</h3>
          <p>${esc(s.text)}</p>
        </div>
      </article>`).join('');

  return `
    <div class="fy-deco${theme.frieze === 'none' ? ' is-empty' : ''}"></div>

    <header class="fy-head">
      <div class="fy-brandbox">
        <div class="fy-emblem">${emblemSvg(theme)}</div>
        <div>
          <p class="fy-brand-name">${esc(c.brand)}</p>
          <p class="fy-brand-tag">${esc(c.tagline)}</p>
        </div>
      </div>
      ${c.badge ? `<div class="fy-badge">${esc(c.badge)}</div>` : ''}
    </header>

    <section class="fy-hero">
      ${c.kicker ? `<p class="fy-kicker">${esc(c.kicker)}</p>` : ''}
      <h1 class="fy-title">${esc(c.title)}</h1>
      ${c.subtitle ? `<p class="fy-subtitle">${esc(c.subtitle)}</p>` : ''}
      ${c.lead ? `<p class="fy-lead">${esc(c.lead)}</p>` : ''}
    </section>

    <section class="fy-services">
      <h2 class="fy-section-title">${esc(c.servicesTitle)}</h2>
      <div class="fy-grid">${cards}</div>
    </section>

    <section class="fy-cta">
      <div>
        <h3>${esc(c.ctaTitle)}</h3>
        <p>${esc(c.ctaText)}</p>
      </div>
      <div class="fy-btn">${esc(c.ctaButton)}</div>
    </section>

    <footer class="fy-foot">
      <div class="fy-contact">
        <div><span>Téléphone</span><strong>${esc(c.phone)}</strong></div>
        <div><span>E-mail</span><strong>${esc(c.email)}</strong></div>
        <div><span>Site web</span><strong>${esc(c.web)}</strong></div>
        <div><span>Lieu</span><strong>${esc(c.place)}</strong></div>
      </div>
      <p class="fy-note">${esc(c.note)}</p>
    </footer>

    <div class="fy-deco${theme.frieze === 'none' ? ' is-empty' : ''}"></div>
  `;
}

function applyTheme() {
  const theme = getTheme(state.themeId);
  const flyer = $('flyer');
  const page = PAGES[state.format] || PAGES.a4;

  flyer.dataset.theme = theme.id;
  flyer.dataset.format = state.format;

  for (const [key, value] of Object.entries(theme.vars)) flyer.style.setProperty(key, value);
  flyer.style.setProperty('--font-display', theme.fontDisplay);
  flyer.style.setProperty('--font-body', theme.fontBody);
  flyer.style.setProperty('--page-w', page.w);
  flyer.style.setProperty('--page-h', page.h);
  flyer.style.setProperty('--zoom', String(state.zoom));

  // Motif de fond : celui du thème, ou le Ndop si la case est cochée
  const kind = state.ndopBg ? 'ndop' : theme.pattern;
  const tile = (PATTERNS[kind] || PATTERNS.ndop)(patternColors(theme));
  flyer.style.setProperty('--pattern', svgUrl(tile));

  const baseScale = state.patternScale ?? theme.patternScale;
  const scale = state.ndopBg ? Math.round(baseScale * 1.1) : baseScale;
  flyer.style.setProperty('--pattern-scale', `${scale}px`);
  flyer.style.setProperty(
    '--pattern-opacity',
    String((state.patternOpacity ?? theme.patternOpacity ?? 1)),
  );

  // Frise décorative
  if (theme.frieze === 'none') {
    flyer.style.setProperty('--frieze', 'none');
  } else {
    flyer.style.setProperty('--frieze', svgUrl(friezeTile(patternColors(theme), theme.frieze)));
  }

  // Taille de page à l'impression (A4 ou carré 210 × 210 mm)
  let rule = document.getElementById('page-size-rule');
  if (!rule) {
    rule = document.createElement('style');
    rule.id = 'page-size-rule';
    document.head.appendChild(rule);
  }
  rule.textContent = `@media print { @page { size: ${pageCssSize()}; margin: 0; } }`;

  $('stage-theme').textContent = `${theme.name} · ${theme.family}${state.ndopBg ? ' · fond Ndop' : ''}`;
  return theme;
}

function render() {
  const theme = getTheme(state.themeId);
  const flyer = $('flyer');
  flyer.innerHTML = flyerMarkup(state.content, theme);
  applyTheme();
  document.querySelectorAll('.theme-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.theme === state.themeId);
  });
  save();
}

// ── Panneau : thèmes ─────────────────────────────────────────────────────────
function buildThemeList() {
  const list = $('theme-list');
  list.innerHTML = '';
  THEMES.forEach((theme) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'theme-btn';
    btn.dataset.theme = theme.id;
    btn.innerHTML = `
      <span class="tb-swatches">${theme.swatches.map((s) => `<i style="background:${s}"></i>`).join('')}</span>
      <span class="tb-text">
        <span class="tb-name">${esc(theme.name)}</span>
        <span class="tb-family">${esc(theme.family)}</span>
        <span class="tb-blurb">${esc(theme.blurb)}</span>
      </span>`;
    btn.addEventListener('click', () => {
      state.themeId = theme.id;
      state.patternScale = null;
      state.patternOpacity = null;
      syncOptionInputs();
      render();
    });
    list.appendChild(btn);
  });
}

// ── Panneau : champs de contenu ──────────────────────────────────────────────
function fieldInput(key, label, type) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const id = `f-${key}`;
  const value = state.content[key] ?? '';
  const control = type === 'textarea'
    ? `<textarea id="${id}" rows="3">${esc(value)}</textarea>`
    : `<input id="${id}" type="text" value="${esc(value)}" />`;
  wrap.innerHTML = `<label for="${id}">${esc(label)}</label>${control}`;
  const el = wrap.querySelector('textarea, input');
  el.addEventListener('input', () => {
    state.content[key] = el.value;
    render();
  });
  return wrap;
}

function buildFields() {
  const wrap = $('fields');
  wrap.innerHTML = '';
  FIELDS.forEach((group) => {
    const title = document.createElement('p');
    title.className = 'group-title';
    title.textContent = group.group;
    wrap.appendChild(title);
    group.items.forEach((item) => wrap.appendChild(fieldInput(item.key, item.label, item.type)));
  });
}

// ── Panneau : prestations ────────────────────────────────────────────────────
function buildServicesEditor() {
  const wrap = $('services-editor');
  wrap.innerHTML = '';

  state.content.services.forEach((svc, index) => {
    const card = document.createElement('div');
    card.className = 'svc-card';
    card.innerHTML = `
      <div class="svc-card-top">
        <span class="svc-num">${index + 1}</span>
        <select aria-label="Pictogramme ${index + 1}">
          ${ICON_KEYS.map((k) => `<option value="${k}"${k === svc.icon ? ' selected' : ''}>${ICON_LABELS[k] || k}</option>`).join('')}
        </select>
        ${state.content.services.length > 2
          ? `<button type="button" class="svc-del" title="Supprimer cette prestation">×</button>`
          : ''}
      </div>
      <div class="field"><input type="text" value="${esc(svc.title)}" aria-label="Titre de la prestation ${index + 1}" /></div>
      <div class="field" style="margin-bottom:0"><textarea rows="3" aria-label="Texte de la prestation ${index + 1}">${esc(svc.text)}</textarea></div>`;

    const [select, titleInput, textArea] = [
      card.querySelector('select'),
      card.querySelector('input'),
      card.querySelector('textarea'),
    ];
    select.addEventListener('change', () => { svc.icon = select.value; render(); });
    titleInput.addEventListener('input', () => { svc.title = titleInput.value; render(); });
    textArea.addEventListener('input', () => { svc.text = textArea.value; render(); });
    const del = card.querySelector('.svc-del');
    if (del) {
      del.addEventListener('click', () => {
        state.content.services.splice(index, 1);
        buildServicesEditor();
        render();
      });
    }
    wrap.appendChild(card);
  });

  if (state.content.services.length < 6) {
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'btn btn-ghost';
    add.style.width = '100%';
    add.textContent = '+ Ajouter une prestation';
    add.addEventListener('click', () => {
      state.content.services.push({
        icon: 'spark',
        title: 'Nouvelle prestation',
        text: 'Décris cette prestation en une phrase claire et incarnée.',
      });
      buildServicesEditor();
      render();
    });
    wrap.appendChild(add);
  }
}

// ── Réglages ─────────────────────────────────────────────────────────────────
function syncOptionInputs() {
  const theme = getTheme(state.themeId);
  $('opt-ndop').checked = state.ndopBg;
  $('opt-format').value = state.format;
  const scale = state.patternScale ?? theme.patternScale;
  $('opt-scale').value = String(scale);
  $('out-scale').textContent = `${scale} px`;
  const opacity = Math.round((state.patternOpacity ?? theme.patternOpacity ?? 1) * 100);
  $('opt-opacity').value = String(opacity);
  $('out-opacity').textContent = `${opacity} %`;
  $('opt-zoom').value = String(Math.round(state.zoom * 100));
  $('out-zoom').textContent = `${Math.round(state.zoom * 100)} %`;
}

function bindOptions() {
  $('opt-ndop').addEventListener('change', (e) => { state.ndopBg = e.target.checked; render(); });
  $('opt-format').addEventListener('change', (e) => {
    state.format = e.target.value;
    autoFit();
    render();
  });
  $('opt-scale').addEventListener('input', (e) => {
    state.patternScale = Number(e.target.value);
    $('out-scale').textContent = `${state.patternScale} px`;
    render();
  });
  $('opt-opacity').addEventListener('input', (e) => {
    state.patternOpacity = Number(e.target.value) / 100;
    $('out-opacity').textContent = `${e.target.value} %`;
    render();
  });
  $('opt-zoom').addEventListener('input', (e) => {
    state.zoom = Number(e.target.value) / 100;
    $('out-zoom').textContent = `${e.target.value} %`;
    render();
  });
}

/** Ajuste le zoom pour que la page tienne dans la scène. */
function autoFit() {
  const scroll = document.querySelector('.stage-scroll');
  const page = PAGES[state.format] || PAGES.a4;
  const pagePx = (page.mm[0] / 25.4) * 96;
  const available = (scroll?.clientWidth || 900) - 56;
  state.zoom = Math.max(0.25, Math.min(1, Number((available / pagePx).toFixed(3))));
}

// ── Exports ──────────────────────────────────────────────────────────────────
/** Clone de la maquette prêt pour l'export (zoom neutralisé). */
function exportClone() {
  const node = $('flyer').cloneNode(true);
  node.id = 'flyer-export';
  node.style.zoom = '1';
  node.style.removeProperty('--zoom');
  return node;
}

function exportFilename(ext) {
  const theme = getTheme(state.themeId);
  const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'flyer';
  return `flyer-${slug(state.content.brand)}-${theme.id}-${PAGES[state.format].label}.${ext}`;
}

async function exportPNG(dpi = 300) {
  const btn = $('btn-png');
  btn.disabled = true;
  status('Rendu du PNG en cours…');
  try {
    const page = PAGES[state.format] || PAGES.a4;
    const baseW = (page.mm[0] / 25.4) * 96;
    const baseH = (page.mm[1] / 25.4) * 96;
    const k = dpi / 96;
    const W = Math.round(baseW * k);
    const H = Math.round(baseH * k);
    const node = exportClone();

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`
      + `<foreignObject x="0" y="0" width="${W}" height="${H}">`
      + `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${W}px;height:${H}px;overflow:hidden">`
      + `<style>${FLYER_CSS}</style>`
      + `<div style="transform:scale(${k});transform-origin:0 0;width:${baseW}px;height:${baseH}px">`
      + node.outerHTML
      + `</div></div></foreignObject></svg>`;

    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('Le navigateur n’a pas pu rasteriser la maquette.'));
      img.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    canvas.getContext('2d').drawImage(img, 0, 0, W, H);
    URL.revokeObjectURL(url);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Export PNG impossible.');
    download(blob, exportFilename('png'));
    status(`PNG exporté (${W} × ${H} px, ${dpi} dpi). Les polices Google sont remplacées par leurs polices de repli dans l’image.`);
  } catch (err) {
    status(`Export PNG : ${err.message} — utilise « Imprimer / PDF » en secours.`, true);
  } finally {
    btn.disabled = false;
  }
}

function exportHTML() {
  const node = exportClone();
  const theme = getTheme(state.themeId);
  const doc = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>${esc(state.content.brand)} — flyer (${esc(theme.name)})</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="${FONTS_HREF}" rel="stylesheet" />
<link rel="stylesheet" href="styles/flyer.css" />
<style>${FLYER_CSS}</style>
<style>
  @page { size: ${pageCssSize()}; margin: 0; }
  body { margin: 0; display: flex; justify-content: center; padding: 24px; background: #0f172a; }
</style>
</head>
<body>
${node.outerHTML}
</body>
</html>`;
  download(new Blob([doc], { type: 'text/html;charset=utf-8' }), exportFilename('html'));
  status('HTML autonome exporté (ouvrable partout, imprimable en PDF).');
}

function pageCssSize() {
  const page = PAGES[state.format] || PAGES.a4;
  return `${page.mm[0]}mm ${page.mm[1]}mm`;
}

function exportJSON() {
  download(
    new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }),
    exportFilename('json'),
  );
  status('Projet exporté en JSON.');
}

function importJSON(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result));
      const content = data.content || data;
      state.content = { ...structuredClone(DEFAULT_CONTENT), ...content };
      state.themeId = data.themeId || state.themeId;
      state.ndopBg = Boolean(data.ndopBg);
      state.format = PAGES[data.format] ? data.format : 'a4';
      if (!Array.isArray(state.content.services) || !state.content.services.length) {
        state.content.services = structuredClone(DEFAULT_CONTENT.services);
      }
      buildFields();
      buildServicesEditor();
      syncOptionInputs();
      render();
      status('Projet importé.');
    } catch {
      status('Fichier illisible : projet JSON invalide.', true);
    }
  };
  reader.readAsText(file);
}

function resetAll() {
  if (!window.confirm('Réinitialiser le contenu et revenir au thème Ndop ?')) return;
  state.themeId = DEFAULT_THEME;
  state.content = structuredClone(DEFAULT_CONTENT);
  state.ndopBg = false;
  state.format = 'a4';
  state.patternScale = null;
  state.patternOpacity = null;
  buildFields();
  buildServicesEditor();
  autoFit();
  syncOptionInputs();
  render();
  status('Maquette réinitialisée.');
}

// ── Démarrage ────────────────────────────────────────────────────────────────
load();
buildThemeList();
buildFields();
buildServicesEditor();
bindOptions();
if (!localStorage.getItem(STORAGE_KEY)) autoFit();
syncOptionInputs();
render();

$('btn-print').addEventListener('click', () => window.print());
$('btn-png').addEventListener('click', () => exportPNG(300));
$('btn-html').addEventListener('click', exportHTML);
$('btn-json').addEventListener('click', exportJSON);
$('btn-reset').addEventListener('click', resetAll);
$('btn-import').addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) importJSON(file);
  e.target.value = '';
});

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const previous = state.zoom;
    autoFit();
    if (Math.abs(previous - state.zoom) > 0.005) {
      syncOptionInputs();
      render();
    }
  }, 180);
});
