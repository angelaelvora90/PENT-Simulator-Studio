// ─────────────────────────────────────────────────────────────────────────────
// app.js — Point d'entrée : montage du canvas, barre d'outils, menus, autosave.
// ─────────────────────────────────────────────────────────────────────────────
import {
  state, onChange, emit, select, undo, redo, saveLocal, loadLocal, loadProject,
  emptyProject, addZone, makeZone, duplicateSelected, removeSelected, pushHistory,
} from './state.js';
import { mount, render, fitToContent, setZoom, svgElement } from './render.js';
import { attachInteractions } from './interactions.js';
import { renderPalette, renderInspector, setTab, refresh, updateStatus } from './panels.js';
import { PRESETS, presetPme } from './presets.js';
import { arrangeByZones, arrangeTree, tidyZones } from './layout.js';
import { exportPNG, exportSVG, exportJSON, exportMarkdown, buildSvgString } from './export.js';
import { buildVisualReportMarkup, downloadVisualReport, REPORT_STYLES, selectVisualReportPage } from './report.js';
import { buildDeviceDetailsMarkup } from './device-details.js';
import { MEDIA, MEDIA_MAP } from './devices.js';

const $ = (id) => document.getElementById(id);

function showConfirm(message, title = 'Confirmer') {
  const overlay = $('confirm-overlay');
  $('confirm-title').textContent = title;
  $('confirm-message').textContent = message;
  overlay.hidden = false;
  return new Promise((resolve) => {
    const finish = (accepted) => {
      overlay.hidden = true;
      $('confirm-ok').removeEventListener('click', onOk);
      $('confirm-cancel').removeEventListener('click', onCancel);
      overlay.removeEventListener('click', onBackdrop);
      resolve(accepted);
    };
    const onOk = () => finish(true);
    const onCancel = () => finish(false);
    const onBackdrop = (ev) => { if (ev.target === overlay) finish(false); };
    $('confirm-ok').addEventListener('click', onOk);
    $('confirm-cancel').addEventListener('click', onCancel);
    overlay.addEventListener('click', onBackdrop);
  });
}

function setHelp(open) {
  $('help-overlay').hidden = !open;
  if (open) $('help-close').focus();
}

function leaveWelcome() {
  $('workspace').classList.remove('welcome-mode');
  document.body.classList.remove('welcome-mode');
}

function showVisualReport() {
  const report = $('report-view');
  report.innerHTML = `<style>${REPORT_STYLES}</style>${buildVisualReportMarkup(state.project, buildSvgString())}`;
  report.hidden = false;
  $('app').classList.add('report-mode');
}

function returnToEditor() {
  $('app').classList.remove('report-mode');
  $('report-view').hidden = true;
}

let detailsReturnFocus = null;
function openDeviceDetails(id) {
  const node = state.project.nodes.find((candidate) => candidate.id === id);
  if (!node) return;
  detailsReturnFocus = document.activeElement;
  $('device-details-content').innerHTML = buildDeviceDetailsMarkup(
    node, state.project, state.ui.simulation, state.ui.simulationMeta,
  );
  $('device-details-overlay').hidden = false;
  $('device-details-dialog').focus();
}

function closeDeviceDetails({ restoreFocus = true } = {}) {
  $('device-details-overlay').hidden = true;
  if (restoreFocus && detailsReturnFocus?.isConnected) detailsReturnFocus.focus();
}

// ── Démarrage ────────────────────────────────────────────────────────────────
const canvasWrap = $('canvas-wrap');
const linkMediaSelect = $('link-media-select');
linkMediaSelect.innerHTML = MEDIA.map((media) =>
  `<option value="${media.id}">${media.label}</option>`).join('');
linkMediaSelect.value = state.ui.linkMedia;
linkMediaSelect.addEventListener('change', () => {
  if (!MEDIA_MAP[linkMediaSelect.value]) {
    linkMediaSelect.value = state.ui.linkMedia;
    toast('Choisissez un type de liaison valide.');
    return;
  }
  state.ui.linkMedia = linkMediaSelect.value;
});
mount($('canvas-svg'));
attachInteractions(canvasWrap);

const restored = loadLocal();
if (!restored) loadProject(emptyProject());
$('workspace').classList.add('welcome-mode');
document.body.classList.add('welcome-mode');
if (restored) {
  $('welcome-title').textContent = 'Reprendre votre projet.';
  $('welcome-copy').textContent = `${state.project.name || 'Votre architecture réseau'} est prêt à continuer.`;
  $('welcome-resume').hidden = false;
  $('welcome-create').textContent = 'Nouvelle architecture';
  $('welcome-create').classList.remove('primary');
  $('welcome-demo').hidden = true;
}

render();
requestAnimationFrame(() => {
  fitToContent();
  render();
});
renderPalette();
refresh('project');

async function confirmReplaceProject(message, title) {
  if (!state.project.nodes.length && !state.project.zones.length) return true;
  return showConfirm(message, title);
}

$('welcome-resume').addEventListener('click', () => {
  leaveWelcome();
  render();
  refresh('project');
});
$('welcome-create').addEventListener('click', async () => {
  const accepted = await confirmReplaceProject(
    'Créer une nouvelle architecture remplacera le projet actuellement chargé. Exportez-le si vous souhaitez en conserver une copie.',
    'Nouvelle architecture ?',
  );
  if (!accepted) return;
  loadProject(emptyProject());
  saveLocal();
  leaveWelcome();
  render();
  refresh('project');
});
$('welcome-demo').addEventListener('click', async () => {
  const accepted = await confirmReplaceProject(
    'Explorer la maquette de démonstration remplacera le schéma actuellement chargé.',
    'Remplacer le schéma ?',
  );
  if (!accepted) return;
  leaveWelcome();
  loadProject(presetPme());
  requestAnimationFrame(() => { fitToContent(); render(); refresh('project'); });
  saveLocal();
});
$('welcome-templates').addEventListener('click', (ev) => {
  ev.stopPropagation();
  leaveWelcome();
  openMenu($('menu-preset'), $('welcome-templates'));
});
$('welcome-import').addEventListener('click', () => {
  leaveWelcome();
  $('btn-import').click();
});

// ── Boucle de rafraîchissement ───────────────────────────────────────────────
onChange((_state, reason) => {
  if (reason === 'undo' || reason === 'redo' || reason === 'save' || reason === 'delete'
    || reason === 'duplicate' || reason === 'export-report') return;
  render();
  refresh(reason);
  $('zoom-val').textContent = `${Math.round(state.ui.zoom * 100)} %`;
  const nameInput = $('project-name');
  if (document.activeElement !== nameInput) nameInput.value = state.project.name || '';
});

// ── Barre d'outils ───────────────────────────────────────────────────────────
$('project-name').addEventListener('input', (ev) => {
  state.project.name = ev.target.value;
  updateStatus();
  state.ui.dirty = true;
});

$('btn-undo').addEventListener('click', () => { if (undo()) toast('Annulé'); });
$('btn-redo').addEventListener('click', () => { if (redo()) toast('Rétabli'); });

$('btn-zoom-in').addEventListener('click', () => { setZoom(state.ui.zoom * 1.2); render(); });
$('btn-zoom-out').addEventListener('click', () => { setZoom(state.ui.zoom / 1.2); render(); });
$('btn-fit').addEventListener('click', () => { fitToContent(); render(); });

$('btn-flows').addEventListener('click', (ev) => {
  state.ui.flows = !state.ui.flows;
  ev.currentTarget.classList.toggle('on', state.ui.flows);
  render();
});
$('btn-snap').addEventListener('click', (ev) => {
  state.ui.snap = !state.ui.snap;
  ev.currentTarget.classList.toggle('on', state.ui.snap);
  toast(state.ui.snap ? 'Aimantage activé' : 'Aimantage désactivé');
});

$('btn-save').addEventListener('click', () => {
  if (saveLocal()) {
    showVisualReport();
    toast('Projet enregistré — voici sa visualisation.');
  }
  else toast('Impossible d’enregistrer : stockage du navigateur indisponible');
  refresh('save');
});
$('report-view').addEventListener('click', (event) => {
  const page = event.target.closest('[data-report-page]')?.dataset.reportPage;
  if (page) {
    selectVisualReportPage($('report-view'), page);
    return;
  }
  const action = event.target.closest('[data-report-action]')?.dataset.reportAction;
  if (action === 'edit') returnToEditor();
  if (action === 'download') {
    downloadVisualReport(state.project, buildSvgString());
    toast('Rapport visuel téléchargé. Ouvrez-le pour l’imprimer ou le convertir en PDF.');
  }
  if (action === 'print') window.print();
});
$('canvas-svg').addEventListener('netarch:device-details', (event) => {
  openDeviceDetails(event.detail?.id);
});
$('canvas-svg').addEventListener('netarch:link-created', (event) => {
  const media = MEDIA_MAP[event.detail?.media] || MEDIA_MAP.copper;
  toast(`Liaison créée : ${media.label}. Vous pouvez encore modifier ses propriétés à droite.`);
});
$('device-details-overlay').addEventListener('click', (event) => {
  if (event.target === $('device-details-overlay') || event.target.closest('[data-detail-close]')) {
    closeDeviceDetails();
    return;
  }
  const page = event.target.closest('[data-device-page]')?.dataset.devicePage;
  if (page) {
    for (const content of $('device-details-content').querySelectorAll('[data-device-content]')) {
      content.hidden = content.dataset.deviceContent !== page;
    }
    for (const tab of $('device-details-content').querySelectorAll('[data-device-page]')) {
      tab.setAttribute('aria-pressed', String(tab.dataset.devicePage === page));
    }
    return;
  }
  if (event.target.closest('[data-detail-config]')) {
    const nodeId = state.selection.kind === 'node' ? state.selection.id : null;
    closeDeviceDetails({ restoreFocus: false });
    if (nodeId) {
      setTab('props');
      requestAnimationFrame(() => document.querySelector('#panel-body [data-f="name"]')?.focus());
    }
  }
});

$('btn-new-zone').addEventListener('click', () => {
  addZone(makeZone(80, 80, 460, 320, { name: `Zone ${state.project.zones.length + 1}` }));
  toast('Zone créée — redimensionnez-la puis placez vos équipements dedans');
});
$('btn-tidy-zones').addEventListener('click', tidyZones);
$('btn-help').addEventListener('click', () => setHelp(true));
$('help-close').addEventListener('click', () => setHelp(false));
$('help-overlay').addEventListener('click', (ev) => { if (ev.target === $('help-overlay')) setHelp(false); });

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => setTab(tab.dataset.tab));
});

// ── Menus déroulants ─────────────────────────────────────────────────────────
function openMenu(menuEl, anchor) {
  document.querySelectorAll('.dropdown.open').forEach((m) => { if (m !== menuEl) m.classList.remove('open'); });
  const open = menuEl.classList.toggle('open');
  if (!open) return;
  const r = anchor.getBoundingClientRect();
  menuEl.style.top = `${r.bottom + 6}px`;
  menuEl.style.left = `${Math.max(10, Math.min(r.left, window.innerWidth - 260))}px`;
}

document.addEventListener('click', (ev) => {
  if (!ev.target.closest('.dropdown') && !ev.target.closest('.toolbar .btn')) {
    document.querySelectorAll('.dropdown.open').forEach((m) => m.classList.remove('open'));
  }
});

$('menu-preset').innerHTML = PRESETS.map((p) => `
  <button data-preset="${p.id}"><span><b>${p.label}</b><small>${p.description}</small></span></button>`)
  .join('')
  + '<div class="dd-sep"></div>'
  + '<button data-preset="blank"><span><b>Schéma vierge</b><small>Canvas vide, à vous de jouer.</small></span></button>'
  + '<button data-preset="blank-zones"><span><b>Vierge + 3 zones</b><small>Internet / DMZ / LAN pré-dessinés.</small></span></button>';

$('menu-layout').innerHTML = `
  <button data-layout="zones"><span><b>Disposition par zones</b><small>Range les équipements dans leur zone et aligne les zones.</small></span></button>
  <button data-layout="tree"><span><b>Disposition hiérarchique</b><small>Couches successives depuis la bordure Internet.</small></span></button>
  <button data-layout="tidy"><span><b>Ajuster les zones</b><small>Recadre chaque zone autour de ses équipements.</small></span></button>`;

$('menu-export').innerHTML = `
  <button data-export="png"><span><b>Image PNG</b><small>Pour une présentation ou un document.</small></span></button>
  <button data-export="svg"><span><b>Vectoriel SVG</b><small>Redimensionnable sans perte.</small></span></button>
  <button data-export="json"><span><b>Projet JSON</b><small>Réimportable pour poursuivre le travail.</small></span></button>
  <div class="dd-sep"></div>
  <button data-export="md"><span><b>Rapport Markdown</b><small>Inventaire, adressage, filtrage et audit.</small></span></button>
  <button data-export="visual"><span><b>Rapport visuel HTML</b><small>Graphiques, topologie, inventaire et routes.</small></span></button>`;

$('btn-preset').addEventListener('click', (ev) => { ev.stopPropagation(); openMenu($('menu-preset'), ev.currentTarget); });
$('btn-layout').addEventListener('click', (ev) => { ev.stopPropagation(); openMenu($('menu-layout'), ev.currentTarget); });
$('btn-export').addEventListener('click', (ev) => { ev.stopPropagation(); openMenu($('menu-export'), ev.currentTarget); });

$('menu-preset').addEventListener('click', async (ev) => {
  const id = ev.target.closest('[data-preset]')?.dataset.preset;
  if (!id) return;
  const apply = () => {
    leaveWelcome();
    if (id === 'blank') loadProject(emptyProject());
    else if (id === 'blank-zones') {
      const p = emptyProject();
      p.name = 'Nouvelle architecture';
      p.zones = [
        makeZone(60, 60, 420, 260, { name: 'Internet / Bordure', color: '#38bdf8' }),
        makeZone(60, 360, 420, 260, { name: 'DMZ', color: '#ef4444', cidr: '10.0.3.0/24', vlan: '30' }),
        makeZone(520, 60, 520, 560, { name: 'LAN', color: '#22c55e', cidr: '10.0.1.0/24', vlan: '10' }),
      ];
      loadProject(p);
    } else {
      const preset = PRESETS.find((x) => x.id === id);
      loadProject(preset.build());
    }
    requestAnimationFrame(() => { fitToContent(); render(); refresh('project'); });
    saveLocal();
    toast('Modèle chargé');
  };
  if (state.ui.dirty || state.project.nodes.length || state.project.zones.length) {
    const accepted = await showConfirm('Charger ce modèle remplacera le schéma courant.', 'Remplacer le schéma ?');
    if (!accepted) return;
  }
  apply();
  $('menu-preset').classList.remove('open');
});

$('menu-layout').addEventListener('click', (ev) => {
  const mode = ev.target.closest('[data-layout]')?.dataset.layout;
  if (!mode) return;
  if (mode === 'zones') arrangeByZones();
  if (mode === 'tree') arrangeTree();
  if (mode === 'tidy') tidyZones();
  $('menu-layout').classList.remove('open');
});

$('menu-export').addEventListener('click', async (ev) => {
  const kind = ev.target.closest('[data-export]')?.dataset.export;
  if (!kind) return;
  $('menu-export').classList.remove('open');
  try {
    if (kind === 'png') { await exportPNG(2); }
    if (kind === 'svg') exportSVG();
    if (kind === 'json') exportJSON();
    if (kind === 'md') exportMarkdown();
    if (kind === 'visual') downloadVisualReport(state.project, buildSvgString());
    toast('Export terminé');
  } catch (err) {
    toast(`Export impossible : ${err.message}`);
  }
});

// ── Import ───────────────────────────────────────────────────────────────────
$('btn-import').addEventListener('click', () => $('file-import').click());
$('file-import').addEventListener('change', async (ev) => {
  const file = ev.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    const project = data.project || data;
    if (!project.nodes || !Array.isArray(project.nodes)) throw new Error('format inattendu');
    loadProject(project);
    requestAnimationFrame(() => { fitToContent(); render(); refresh('project'); });
    saveLocal();
    toast(`« ${project.name || file.name} » importé`);
  } catch (err) {
    toast(`Import impossible : ${err.message}`);
  } finally {
    ev.target.value = '';
  }
});

// ── Recherche palette ────────────────────────────────────────────────────────
$('palette-search').addEventListener('input', (ev) => {
  state.ui.paletteQuery = ev.target.value;
  renderPalette();
});

// ── Événements émis par les modules ──────────────────────────────────────────
onChange((_state, reason) => {
  if (reason === 'undo') { render(); refresh('history'); $('zoom-val').textContent = `${Math.round(state.ui.zoom * 100)} %`; toast('Annulé'); }
  if (reason === 'redo') { render(); refresh('history'); toast('Rétabli'); }
  if (reason === 'delete') { removeSelected(); }
  if (reason === 'duplicate') { duplicateSelected(); }
  if (reason === 'save') {
    if (saveLocal()) {
      showVisualReport();
      toast('Projet enregistré — voici sa visualisation.');
    } else toast('Impossible d’enregistrer : stockage du navigateur indisponible');
  }
  if (reason === 'export-report') exportMarkdown();
  if (reason === 'placing') renderPalette();
});

// ── Autosauvegarde ───────────────────────────────────────────────────────────
// `unref` n'existe que sous Node : il évite que la minuterie maintienne le
// processus de test en vie. Dans un navigateur, l'appel est ignoré.
const autosaveTimer = setInterval(() => { if (state.ui.dirty) saveLocal(); }, 15000);
autosaveTimer?.unref?.();
window.addEventListener('beforeunload', () => { if (state.ui.dirty) saveLocal(); });
window.addEventListener('resize', () => render());
window.addEventListener('keydown', (ev) => {
  if (ev.key !== 'Escape') return;
  if (!$('device-details-overlay').hidden) closeDeviceDetails();
  if (!$('help-overlay').hidden) setHelp(false);
  if (!$('confirm-overlay').hidden) $('confirm-cancel').click();
});

// ── Notifications ────────────────────────────────────────────────────────────
let toastTimer;
function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

// Raccourcis : sélection initiale utile
select(null, null);
console.info('BantuCrea Studio — NetArch prêt. Projet :', state.project.name);
export { pushHistory };
