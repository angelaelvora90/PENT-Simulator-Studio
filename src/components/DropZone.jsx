import { useRef, useState } from 'react';
import { IconUpload, IconShield, IconRadar, IconCopy, IconCheck } from './Icons.jsx';

const NMAP_CMD = 'nmap -sV -sC -O -oX audit.xml <cible>';

export default function DropZone({ onFiles, onDemo, error }) {
  const [drag, setDrag] = useState(false);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef(null);

  const handleDrop = (e) => {
    e.preventDefault();
    setDrag(false);
    const files = [...e.dataTransfer.files];
    if (files.length) onFiles(files);
  };

  const copyCmd = async () => {
    try {
      await navigator.clipboard.writeText(NMAP_CMD);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* Clipboard may be unavailable in the current browser context. */
    }
  };

  return (
    <main className="welcome-page">
      <div className="welcome-shell animate-slide-in-up">
        <div className="welcome-illustration" aria-hidden="true">
          <svg viewBox="0 0 310 215" fill="none">
            <path className="illustration-link illustration-link-a" d="M155 108 78 52M155 108 235 48M155 108 66 161M155 108 245 163M155 108 155 32" />
            <path className="illustration-link illustration-link-b" d="M78 52 66 161M235 48 245 163" />
            <circle className="illustration-orbit" cx="155" cy="108" r="52" />
            <circle className="illustration-center" cx="155" cy="108" r="25" />
            <path d="M144 108h22m-6-7 7 7-7 7m-13-2h-6m0 0 5-5m-5 5 5 5" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <g className="illustration-node illustration-node-top">
              <rect x="138" y="15" width="34" height="34" rx="11" />
              <path d="M146 25h18v5h-18zm0 9h18v5h-18z" />
              <circle cx="150" cy="27.5" r="1" /><circle cx="150" cy="36.5" r="1" />
            </g>
            <g className="illustration-node illustration-node-left">
              <rect x="61" y="35" width="34" height="34" rx="11" />
              <rect x="69" y="43" width="18" height="13" rx="2" />
              <path d="M75 60h6m-3-4v4" />
            </g>
            <g className="illustration-node illustration-node-right">
              <rect x="218" y="31" width="34" height="34" rx="11" />
              <path d="M226 43h18v12h-18zM230 47h2m3 0h5m-10 4h2m3 0h5" />
            </g>
            <g className="illustration-node illustration-node-bottom-left">
              <rect x="49" y="144" width="34" height="34" rx="11" />
              <circle cx="66" cy="161" r="7" />
              <path d="M66 158v6m-3-3h6" />
            </g>
            <g className="illustration-node illustration-node-bottom-right">
              <rect x="228" y="146" width="34" height="34" rx="11" />
              <path d="M237 155h16v12h-16zm4 15h8" />
              <circle cx="241" cy="159" r="1" /><circle cx="249" cy="159" r="1" />
            </g>
            <circle className="illustration-pulse" cx="155" cy="108" r="25" />
          </svg>
          <span>RÉSEAU DÉTECTÉ</span>
        </div>
        <p className="welcome-eyebrow"><IconRadar className="h-4 w-4" /> Cartographie réseau · Analyse locale</p>
        <h2>Votre réseau, <span>en un coup d’œil.</span></h2>
        <p className="welcome-intro">Importez un scan Nmap pour visualiser vos équipements et repérer les alertes importantes.</p>

        <div
          role="button"
          tabIndex={0}
          aria-label="Importer des fichiers XML Nmap"
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={handleDrop}
          className={`welcome-drop${drag ? ' is-dragging' : ''}`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".xml,text/xml,application/xml"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = [...e.target.files];
              if (files.length) onFiles(files);
              e.target.value = '';
            }}
          />
          <span className="welcome-upload-icon"><IconUpload className="h-6 w-6" /></span>
          <div className="welcome-drop-copy">
            <b>{drag ? 'Déposez vos fichiers ici' : 'Déposez vos fichiers XML Nmap'}</b>
            <span>ou cliquez pour parcourir · plusieurs scans acceptés</span>
          </div>
          <span className="welcome-browse">Importer un scan</span>
        </div>

        {error && <div className="welcome-error">{error}</div>}

        <div className="welcome-actions">
          <button onClick={onDemo} className="welcome-demo">
            <span className="welcome-demo-icon">↗</span>
            <span><b>Explorer la démo</b><small>Découvrir la carte sans importer de fichier</small></span>
          </button>
        </div>

        <details className="welcome-help">
          <summary>Comment générer un scan Nmap ?</summary>
          <div className="welcome-command">
            <code>{NMAP_CMD}</code>
            <button onClick={copyCmd} title="Copier la commande" aria-label="Copier la commande Nmap">
              {copied ? <IconCheck className="h-4 w-4" /> : <IconCopy className="h-4 w-4" />}
            </button>
          </div>
        </details>

        <p className="welcome-privacy"><IconShield className="h-4 w-4" /> Vos fichiers restent dans ce navigateur.</p>
      </div>
    </main>
  );
}
