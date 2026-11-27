import { useMemo, useState } from 'react';
import { RISK_COLORS, RISK_LABELS } from '../lib/icons.js';

const Stat = ({ label, value, hint, children, onClick, expanded }) => (
  <button
    type="button"
    onClick={onClick}
    aria-expanded={expanded}
    title={hint || `Cliquer pour ${label.toLowerCase()}`}
    className="stat-card flex items-center gap-2.5 px-3 py-1.5 text-left transition hover:bg-slate-800/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400"
  >
    {children}
    <span className="leading-tight">
      <span className="block text-sm font-bold tabular-nums text-slate-100">{value}</span>
      <span className="block text-[10px] uppercase tracking-wide text-slate-500">{label}</span>
    </span>
  </button>
);

const Dot = ({ color }) => <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />;

export default function StatsBar({ hosts, displayed, onQuickFilter }) {
  const [detail, setDetail] = useState(null);
  const stats = useMemo(() => {
    const openPorts = new Map();
    const subnets = new Map();
    const byLevel = { critical: 0, high: 0, medium: 0, low: 0, none: 0 };
    let findings = 0;
    for (const host of hosts) {
      byLevel[host.risk.level] += 1;
      findings += host.risk.findings.length;
      subnets.set(host.subnet, (subnets.get(host.subnet) || 0) + 1);
      for (const port of host.ports) {
        if (port.state !== 'open') continue;
        if (!openPorts.has(port.port)) openPorts.set(port.port, new Set());
        openPorts.get(port.port).add(host.id);
      }
    }
    return {
      openPorts: [...openPorts.values()].reduce((total, hostsForPort) => total + hostsForPort.size, 0),
      ports: [...openPorts.entries()]
        .map(([port, hostsForPort]) => ({ port, hosts: hostsForPort.size }))
        .sort((a, b) => b.hosts - a.hosts || a.port - b.port),
      subnets: [...subnets.entries()]
        .map(([subnet, count]) => ({ subnet, count }))
        .sort((a, b) => a.subnet.localeCompare(b.subnet)),
      byLevel,
      findings,
    };
  }, [hosts]);

  const applyFilter = (patch) => {
    setDetail(null);
    onQuickFilter(patch);
  };

  return (
    <section className="relative z-30 shrink-0 border-b border-slate-800 bg-slate-950/60">
      <div className="flex flex-wrap items-stretch divide-x divide-slate-800/80 overflow-x-auto">
        <Stat label="Hôtes actifs" value={hosts.length} onClick={() => applyFilter({})}>
          <Dot color="#38bdf8" />
        </Stat>
        <Stat
          label="Ports ouverts"
          value={stats.openPorts}
          hint="Ouvrir la répartition des ports détectés"
          expanded={detail === 'ports'}
          onClick={() => setDetail((current) => current === 'ports' ? null : 'ports')}
        >
          <Dot color="#7dd3fc" />
        </Stat>
        <Stat
          label="Sous-réseaux"
          value={stats.subnets.length}
          hint="Ouvrir les sous-réseaux détectés"
          expanded={detail === 'subnets'}
          onClick={() => setDetail((current) => current === 'subnets' ? null : 'subnets')}
        >
          <Dot color="#a78bfa" />
        </Stat>
        <Stat
          label="Vulnérabilités"
          value={stats.findings}
          hint="Afficher les hôtes qui présentent des vulnérabilités"
          onClick={() => applyFilter({ vulnOnly: true })}
        >
          <Dot color="#f59e0b" />
        </Stat>
        <div className="flex items-center gap-3 px-3 py-1.5">
          <div className="text-[10px] uppercase tracking-wide text-slate-500">Hôtes par risque</div>
          {['critical', 'high', 'medium', 'low', 'none'].map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => applyFilter({ risks: [level] })}
              title={`Afficher les hôtes à risque ${RISK_LABELS[level].toLowerCase()}`}
              className="flex items-center gap-1 rounded px-1 text-xs font-semibold tabular-nums transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400"
              style={{ color: RISK_COLORS[level] }}
            >
              <Dot color={RISK_COLORS[level]} /> {stats.byLevel[level]}
            </button>
          ))}
        </div>
        {displayed !== hosts.length && (
          <div className="ml-auto flex items-center gap-2 px-3 py-1.5">
            <span className="rounded-md border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
              {displayed} / {hosts.length} affichés
            </span>
          </div>
        )}
      </div>
      {detail && (
        <div className="border-t border-slate-800 px-3 py-2.5">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-[11px] font-semibold text-slate-300">
              {detail === 'ports' ? 'Ports ouverts détectés — choisir pour filtrer' : 'Sous-réseaux détectés — choisir pour isoler'}
            </p>
            <button type="button" onClick={() => setDetail(null)} className="text-[11px] text-slate-500 hover:text-slate-200">Fermer</button>
          </div>
          {detail === 'ports' ? (
            <div className="flex flex-wrap gap-1.5">
              {stats.ports.length ? stats.ports.map(({ port, hosts: hostCount }) => (
                <button
                  key={port}
                  type="button"
                  onClick={() => applyFilter({ ports: String(port) })}
                  className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-sky-300 hover:border-sky-500/60"
                >
                  {port} <span className="font-sans text-slate-500">· {hostCount} hôte{hostCount > 1 ? 's' : ''}</span>
                </button>
              )) : <span className="text-xs text-slate-500">Aucun port ouvert dans cette analyse.</span>}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {stats.subnets.map(({ subnet, count }) => (
                <button
                  key={subnet}
                  type="button"
                  onClick={() => applyFilter({ q: subnet })}
                  className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[11px] text-violet-300 hover:border-violet-500/60"
                >
                  {subnet} <span className="font-sans text-slate-500">· {count} hôte{count > 1 ? 's' : ''}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
