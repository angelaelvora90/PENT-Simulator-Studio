import { auditProject, zoneOf } from './audit.js';
import { deviceMeta } from './devices.js';
import { cidrInfo, ipInCidr, isValidIPv4 } from './net.js';
import { escapeHtml } from './render.js';

const RISK_LEVELS = [
  ['critical', 'Critique', '#be123c'],
  ['high', 'Élevé', '#ea580c'],
  ['medium', 'Moyen', '#d97706'],
  ['low', 'Faible', '#2563eb'],
  ['info', 'Information', '#64748b'],
];

const percent = (value, total) => total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0;

function routeRows(project) {
  const rows = [];
  for (const router of project.nodes) {
    for (const route of Array.isArray(router.routes) ? router.routes : []) {
      const cidr = cidrInfo(route.destination || '');
      const nextHop = (project.links || [])
        .filter((link) => link.state !== 'down' && (link.a === router.id || link.b === router.id))
        .map((link) => project.nodes.find((node) => node.id === (link.a === router.id ? link.b : link.a)))
        .find((node) => node?.ip === route.nextHop && node.status !== 'down');
      rows.push({
        router: router.name,
        destination: route.destination || '—',
        nextHop: route.nextHop || '—',
        metric: route.metric ?? 1,
        valid: cidr.valid && isValidIPv4(route.nextHop) && Boolean(nextHop),
      });
    }
  }
  return rows;
}

export function buildVisualReportMarkup(project, diagram) {
  const audit = auditProject(project);
  const findingCounts = Object.fromEntries(RISK_LEVELS.map(([key]) => [key, audit.findings.filter((finding) => finding.severity === key).length]));
  const nodes = project.nodes || [];
  const links = project.links || [];
  const zones = project.zones || [];
  const at = project.scenario?.at ? new Date(project.scenario.at) : null;
  const scenarioDate = at && Number.isFinite(at.getTime()) ? at.toLocaleString('fr-FR') : 'Non renseignée';
  const environmentLabels = {
    office: 'Bureau', campus: 'Campus', datacenter: 'Centre de données',
    industrial: 'Site industriel', cloud: 'Cloud', other: 'Autre',
  };
  const environment = environmentLabels[project.scenario?.environment] || 'Autre';
  const zoneData = zones.map((zone) => {
    const info = cidrInfo(zone.cidr || '');
    const members = nodes.filter((node) => zoneOf(node, zones)?.id === zone.id);
    const assigned = members.filter((node) => node.ip && info.valid && ipInCidr(node.ip, info.cidr)).length;
    return { zone, info, members, assigned, occupancy: info.valid ? percent(assigned, info.usable) : 0 };
  });
  const typeCounts = new Map();
  for (const node of nodes) {
    const label = deviceMeta(node.type).label;
    typeCounts.set(label, (typeCounts.get(label) || 0) + 1);
  }
  const maxTypeCount = Math.max(1, ...typeCounts.values());
  const routes = routeRows(project);
  const rows = project.nodes.map((node) => {
    const zone = zoneOf(node, zones);
    const peers = links
      .filter((link) => link.a === node.id || link.b === node.id)
      .map((link) => project.nodes.find((other) => other.id === (link.a === node.id ? link.b : link.a))?.name)
      .filter(Boolean);
    return `<tr><td><strong>${escapeHtml(node.name)}</strong><small>${escapeHtml(deviceMeta(node.type).label)} · ${escapeHtml(node.interfaceName || 'eth0')}</small></td><td>${escapeHtml(zone?.name || 'Hors zone')}</td><td>${escapeHtml(node.ip || '—')}<small>Préfixe : ${escapeHtml(node.cidr || '—')} · MAC : ${escapeHtml(node.mac || '—')}</small><small>Passerelle : ${escapeHtml(node.gateway || '—')} · DNS : ${escapeHtml(node.dns || '—')}</small></td><td>${escapeHtml(node.vlan || zone?.vlan || '—')}</td><td>${escapeHtml(peers.join(', ') || 'Non raccordé')}</td><td>${node.status === 'down' ? 'Hors service' : node.status === 'alert' ? 'Dégradé' : 'Actif'}</td><td>${escapeHtml(node.services || node.exposedPorts || '—')}</td></tr>`;
  }).join('');
  const findingBars = RISK_LEVELS.map(([key, label, color]) => {
    const count = findingCounts[key] || 0;
    const width = percent(count, Math.max(1, ...Object.values(findingCounts)));
    return `<div class="report-bar-row"><span>${label}</span><div class="report-bar-track"><i style="width:${width}%;background:${color}"></i></div><b>${count}</b></div>`;
  }).join('');
  const typeBars = [...typeCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([label, count]) =>
    `<div class="report-bar-row"><span>${escapeHtml(label)}</span><div class="report-bar-track"><i style="width:${percent(count, maxTypeCount)}%;background:#4f46e5"></i></div><b>${count}</b></div>`,
  ).join('') || '<p class="report-muted">Aucun équipement renseigné.</p>';
  const zoneRows = zoneData.map(({ zone, info, members, assigned, occupancy }) =>
    `<tr><td><strong>${escapeHtml(zone.name)}</strong></td><td><code>${escapeHtml(zone.cidr || '—')}</code></td><td>${escapeHtml(zone.vlan || '—')}</td><td>${members.length}</td><td>${info.valid ? `${assigned} / ${info.usable}` : '—'}</td><td><div class="report-usage"><i style="width:${occupancy}%;background:${escapeHtml(zone.color || '#4f46e5')}"></i></div>${occupancy}%</td></tr>`,
  ).join('');
  const routeTable = routes.map((route) =>
    `<tr><td>${escapeHtml(route.router)}</td><td><code>${escapeHtml(route.destination)}</code></td><td><code>${escapeHtml(route.nextHop)}</code></td><td>${escapeHtml(route.metric)}</td><td><span class="report-status ${route.valid ? 'ok' : 'warn'}">${route.valid ? 'Voisin direct actif' : 'À vérifier'}</span></td></tr>`,
  ).join('');
  const findingList = audit.findings.slice(0, 10).map((finding) => {
    const severity = RISK_LEVELS.find(([key]) => key === finding.severity);
    return `<article class="report-finding"><span style="--severity:${severity?.[2] || '#64748b'}">${escapeHtml(severity?.[1] || finding.severity)}</span><div><strong>${escapeHtml(finding.title)}</strong><p>${escapeHtml(finding.detail)}</p></div></article>`;
  }).join('') || '<p class="report-empty">Aucun constat dans l’audit de configuration.</p>';

  return `<div class="visual-report">
    <header class="report-heading">
      <div><p class="report-kicker">BANTUCREA STUDIO · RAPPORT DE RÉSEAU</p><h1>${escapeHtml(project.name || 'Architecture réseau')}</h1>
      <p>${escapeHtml(project.company || 'Entreprise non renseignée')} · ${environment} · ${escapeHtml(project.scenario?.location || 'Lieu non renseigné')} · ${escapeHtml(scenarioDate)} · Auteur : ${escapeHtml(project.author || 'NTACE')}</p></div>
      <div class="report-actions"><button class="btn" type="button" data-report-action="edit">← Retour à l’éditeur</button><button class="btn" type="button" data-report-action="download">Télécharger le rapport</button><button class="btn primary" type="button" data-report-action="print">Imprimer / PDF</button></div>
    </header>
    <nav class="report-nav" aria-label="Pages du rapport">
      <button type="button" data-report-page="overview" aria-controls="report-page-overview" aria-pressed="true">1. Synthèse</button>
      <button type="button" data-report-page="addressing" aria-controls="report-page-addressing" aria-pressed="false">2. Adressage et routes</button>
      <button type="button" data-report-page="inventory" aria-controls="report-page-inventory" aria-pressed="false">3. Équipements</button>
      <button type="button" data-report-page="audit" aria-controls="report-page-audit" aria-pressed="false">4. Audit</button>
    </nav>
    <div class="report-page" id="report-page-overview" data-report-content="overview">
      <section class="report-metrics" aria-label="Indicateurs du projet">
        <article><span>Équipements</span><strong>${nodes.length}</strong><small>${new Set(nodes.map((node) => node.type)).size} types recensés</small></article>
        <article><span>Liaisons</span><strong>${links.length}</strong><small>${links.filter((link) => link.state !== 'down').length} actives · ${links.filter((link) => link.state === 'down').length} interrompue(s)</small></article>
        <article><span>Réseaux / VLAN</span><strong>${zones.length}</strong><small>${new Set(nodes.map((node) => node.vlan).filter(Boolean)).size} VLAN utilisés</small></article>
        <article class="${audit.score < 60 ? 'metric-warning' : ''}"><span>Score d’audit</span><strong>${audit.score}<small>/100</small></strong><small>${audit.findings.length} constat(s) à examiner</small></article>
      </section>
      <section class="report-section">
        <div class="report-section-heading"><div><p class="report-kicker">VUE D’ENSEMBLE</p><h2>Topologie du réseau</h2></div><span>${nodes.length} équipements · ${links.length} liaisons</span></div>
        <div class="report-diagram">${diagram || '<p class="report-empty">Aucun schéma à afficher.</p>'}</div>
      </section>
      <section class="report-grid">
        <article class="report-card"><p class="report-kicker">CONTRÔLES DE CONFIGURATION</p><h2>Constats par gravité</h2>${findingBars}</article>
        <article class="report-card"><p class="report-kicker">INVENTAIRE</p><h2>Équipements par type</h2>${typeBars}</article>
      </section>
    </div>
    <div class="report-page" id="report-page-addressing" data-report-content="addressing" hidden>
      <section class="report-section">
        <div class="report-section-heading"><div><p class="report-kicker">PLAN D’ADRESSAGE</p><h2>Réseaux et utilisation</h2></div><span>Capacité calculée avec les préfixes renseignés</span></div>
        <div class="report-table-wrap"><table><thead><tr><th>Réseau</th><th>CIDR</th><th>VLAN</th><th>Équipements</th><th>IP utilisées / utiles</th><th>Occupation</th></tr></thead><tbody>${zoneRows || '<tr><td colspan="6">Aucun réseau configuré.</td></tr>'}</tbody></table></div>
      </section>
      <section class="report-section">
        <div class="report-section-heading"><div><p class="report-kicker">ROUTAGE</p><h2>Table des routes statiques</h2></div><span>${routes.length} route(s) configurée(s)</span></div>
        <div class="report-table-wrap"><table><thead><tr><th>Routeur</th><th>Destination</th><th>Prochain saut</th><th>Métrique</th><th>Contrôle</th></tr></thead><tbody>${routeTable || '<tr><td colspan="5">Aucune route statique configurée.</td></tr>'}</tbody></table></div>
      </section>
    </div>
    <div class="report-page" id="report-page-inventory" data-report-content="inventory" hidden>
      <section class="report-section">
        <div class="report-section-heading"><div><p class="report-kicker">INVENTAIRE NOMMÉ</p><h2>Équipements et connexions</h2></div><span>Liste issue du schéma sauvegardé</span></div>
        <div class="report-table-wrap"><table><thead><tr><th>Équipement / interface</th><th>Réseau</th><th>Adresse et passerelle</th><th>VLAN</th><th>Raccordé à</th><th>État</th><th>Services déclarés</th></tr></thead><tbody>${rows || '<tr><td colspan="7">Aucun équipement renseigné.</td></tr>'}</tbody></table></div>
      </section>
    </div>
    <div class="report-page" id="report-page-audit" data-report-content="audit" hidden>
      <section class="report-section">
        <div class="report-section-heading"><div><p class="report-kicker">AUDIT LOCAL PÉDAGOGIQUE</p><h2>Points à examiner</h2></div><span>Analyse du modèle uniquement · aucun paquet ni exploitation</span></div>
        <div class="report-findings">${findingList}</div>
      </section>
    </div>
    <footer class="report-footer">Généré localement dans le navigateur · Les résultats décrivent la maquette et ne constituent pas un test sur un réseau réel.</footer>
  </div>`;
}

export function selectVisualReportPage(report, page) {
  const content = [...report.querySelectorAll('[data-report-content]')]
    .find((item) => item.dataset.reportContent === page);
  const button = [...report.querySelectorAll('[data-report-page]')]
    .find((item) => item.dataset.reportPage === page);
  if (!content || !button) return false;
  for (const item of report.querySelectorAll('[data-report-content]')) item.hidden = item !== content;
  for (const tab of report.querySelectorAll('[data-report-page]')) {
    tab.setAttribute('aria-pressed', String(tab === button));
  }
  return true;
}

export function buildVisualReportHtml(project, diagram) {
  const markup = buildVisualReportMarkup(project, diagram);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Rapport réseau — ${escapeHtml(project.name || 'Architecture')}</title><style>${REPORT_STYLES}</style></head><body class="report-document">${markup}<script>document.addEventListener('click',function(event){var button=event.target.closest('[data-report-page]');if(button){var page=button.dataset.reportPage;document.querySelectorAll('[data-report-content]').forEach(function(item){item.hidden=item.dataset.reportContent!==page});document.querySelectorAll('[data-report-page]').forEach(function(item){item.setAttribute('aria-pressed',String(item===button))})}if(event.target.closest('[data-report-action="print"]'))window.print();if(event.target.closest('[data-report-action="edit"]'))window.history.back();if(event.target.closest('[data-report-action="download"]')){var link=document.createElement('a');var url=URL.createObjectURL(new Blob(['<!doctype html>'+document.documentElement.outerHTML],{type:'text/html;charset=utf-8'}));link.href=url;link.download=(document.title||'rapport-reseau').replace(/[^a-z0-9-]+/gi,'-')+'.html';link.click();setTimeout(function(){URL.revokeObjectURL(url)},4000)}});</script></body></html>`;
}

export function downloadVisualReport(project, diagram) {
  const blob = new Blob([buildVisualReportHtml(project, diagram)], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${String(project.name || 'rapport-reseau').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'rapport-reseau'}.html`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const REPORT_STYLES = `
*{box-sizing:border-box}body.report-document{margin:0;background:#f1f5f9;color:#172033}
.visual-report{max-width:1180px;margin:0 auto;padding:34px 28px 50px;color:#172033;font:16px/1.6 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}.visual-report button{font:inherit}.report-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:24px;padding-bottom:24px;border-bottom:1px solid #dbe3ee}.report-heading h1{margin:5px 0;font-size:34px;letter-spacing:-.7px;line-height:1.2}.report-heading>div>p:last-child{margin:8px 0;color:#475569;font-size:15px}.report-kicker{margin:0;color:#4f46e5;font-size:12px;font-weight:800;letter-spacing:1.2px}.report-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}.report-actions button{border:1px solid #cbd5e1;border-radius:9px;padding:9px 12px;background:white;color:#334155;font-size:14px;font-weight:650}.report-actions .primary{background:#4338ca;color:white;border-color:#4338ca}
.report-nav{display:flex;gap:8px;overflow-x:auto;margin:20px 0 8px;padding:4px 2px 10px;border-bottom:1px solid #dbe3ee}.report-nav button{flex:0 0 auto;border:1px solid #cbd5e1;border-radius:10px;padding:10px 14px;background:white;color:#334155;font-size:15px;font-weight:650;cursor:pointer}.report-nav button[aria-pressed="true"]{border-color:#4338ca;background:#eef2ff;color:#3730a3}.report-nav button:focus-visible,.report-actions button:focus-visible{outline:3px solid #a5b4fc;outline-offset:2px}.report-page[hidden]{display:none}
.report-metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:20px 0}.report-metrics article,.report-card,.report-section{border:1px solid #dbe3ee;border-radius:15px;background:white;box-shadow:0 6px 20px #1e293b0a}.report-metrics article{padding:18px}.report-metrics span,.report-metrics small{display:block;color:#475569;font-size:14px}.report-metrics strong{display:block;margin:6px 0;font-size:34px;line-height:1.1}.report-metrics strong small{display:inline;font-size:16px}.report-metrics .metric-warning strong{color:#be123c}
.report-section{margin:15px 0;padding:22px}.report-section-heading{display:flex;justify-content:space-between;align-items:end;gap:14px;margin-bottom:16px}.report-section-heading h2,.report-card h2{margin:3px 0 0;font-size:23px;line-height:1.3}.report-section-heading>span{color:#475569;font-size:14px}.report-diagram{overflow:auto;border-radius:10px;background:#0b1220}.report-diagram svg{display:block;max-width:100%;height:auto;margin:auto}
.report-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:15px 0}.report-card{padding:20px}.report-bar-row{display:grid;grid-template-columns:minmax(120px,180px) 1fr 30px;align-items:center;gap:10px;margin:14px 0;font-size:14px}.report-bar-row>span{color:#334155}.report-bar-track,.report-usage{height:11px;overflow:hidden;border-radius:99px;background:#e2e8f0}.report-bar-track i,.report-usage i{display:block;height:100%;border-radius:inherit}.report-bar-row>b{text-align:right;font-variant-numeric:tabular-nums}.report-muted,.report-empty{color:#475569;font-size:15px}
.report-table-wrap{overflow:auto}.visual-report table{width:100%;border-collapse:collapse;font-size:14px;text-align:left}.visual-report th{padding:12px;background:#f8fafc;color:#475569;font-size:12px;letter-spacing:.5px;text-transform:uppercase;white-space:nowrap}.visual-report td{padding:12px;border-top:1px solid #edf1f6;vertical-align:middle}.visual-report td small{display:block;color:#475569;font-size:13px}.visual-report td code{font:13px ui-monospace,SFMono-Regular,Consolas,monospace}.report-usage{display:inline-block;width:90px;vertical-align:middle;margin-right:6px}.report-status{padding:4px 8px;border-radius:99px;font-size:13px}.report-status.ok{background:#dcfce7;color:#166534}.report-status.warn{background:#ffedd5;color:#9a3412}
.report-findings{display:grid;gap:10px}.report-finding{display:flex;gap:12px;padding:14px;border:1px solid #e2e8f0;border-radius:10px}.report-finding>span{align-self:flex-start;border-radius:99px;background:color-mix(in srgb,var(--severity) 12%,white);padding:4px 9px;color:var(--severity);font-size:13px;font-weight:700;white-space:nowrap}.report-finding strong{font-size:16px}.report-finding p{margin:4px 0 0;color:#475569;font-size:15px}.report-footer{padding:16px 0;color:#475569;font-size:13px;text-align:center}
@media(max-width:760px){.visual-report{padding:20px 14px}.report-heading{display:block}.report-actions{justify-content:flex-start;margin-top:16px}.report-actions button{font-size:13px}.report-metrics{grid-template-columns:repeat(2,1fr)}.report-grid{grid-template-columns:1fr}.report-section-heading{align-items:flex-start;display:block}.report-section-heading>span{display:block;margin-top:6px}.report-heading h1{font-size:28px}.report-nav button{font-size:14px;padding:9px 12px}.report-section{padding:16px}.report-metrics article{padding:14px}}
@media print{body.report-document{background:white}.visual-report{max-width:none;padding:0}.report-nav,.report-actions{display:none}.report-heading,.report-section,.report-card,.report-metrics article{box-shadow:none}.report-page[hidden]{display:block!important}.report-page{break-after:page}.report-page:last-of-type{break-after:auto}.report-section,.report-card,.report-metrics article{break-inside:avoid}.report-diagram{print-color-adjust:exact;-webkit-print-color-adjust:exact}.report-section{margin:10px 0}}
`;
