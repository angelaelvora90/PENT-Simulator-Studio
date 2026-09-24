// ─────────────────────────────────────────────────────────────────────────────
// patterns.js — Motifs de fond générés en SVG (aucune image externe).
//
// Chaque motif est une "tuile" SVG construite avec les couleurs du thème, puis
// encodée en data-URI pour servir de `background-image`. Le motif Ndop peut être
// appliqué à N'IMPORTE quel thème (case « Garder le style Ndop en fond »).
// ─────────────────────────────────────────────────────────────────────────────

/** Encode une chaîne SVG en data-URI utilisable dans du CSS. */
export function svgUrl(svg) {
  return `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}")`;
}

/** Générateur pseudo-aléatoire déterministe (pour les étoiles de « Nuit astrale »). */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ─── Ndop (Bamileke) ─────────────────────────────────────────────────────────
// Toile indigo des Grassfields : losanges concentriques, croix étoilées et lignes
// de points, disposés en rangées alternées comme sur les pagnes royaux.
export function ndopTile(c, size = 160) {
  const h = size / 2;
  const q = size / 4;
  const out = [];

  // Rangée 1 : losanges concentriques + points d'angle
  for (const cx of [q, q * 3]) {
    const cy = q;
    out.push(
      `<rect x="${cx - 26}" y="${cy - 26}" width="52" height="52" transform="rotate(45 ${cx} ${cy})" fill="none" stroke="${c.motif}" stroke-width="3"/>`,
      `<rect x="${cx - 15}" y="${cy - 15}" width="30" height="30" transform="rotate(45 ${cx} ${cy})" fill="${c.motif}"/>`,
      `<circle cx="${cx}" cy="${cy}" r="4.5" fill="${c.bg}"/>`,
    );
    for (const [dx, dy] of [[-30, -30], [30, -30], [-30, 30], [30, 30]]) {
      out.push(`<circle cx="${cx + dx}" cy="${cy + dy}" r="3" fill="${c.motif}"/>`);
    }
  }

  // Rangée 2 : croix étoilées (carrés superposés) + chevrons
  for (const cx of [q, q * 3]) {
    const cy = q * 3;
    out.push(
      `<rect x="${cx - 20}" y="${cy - 20}" width="40" height="40" transform="rotate(45 ${cx} ${cy})" fill="none" stroke="${c.motif}" stroke-width="2.5"/>`,
      `<rect x="${cx - 20}" y="${cy - 20}" width="40" height="40" fill="none" stroke="${c.motif}" stroke-width="2.5"/>`,
      `<circle cx="${cx}" cy="${cy}" r="6" fill="${c.motif}"/>`,
      `<path d="M${cx - 34} ${cy + 30} l8 -8 l8 8 l8 -8 l8 8" fill="none" stroke="${c.motif}" stroke-width="2"/>`,
      `<path d="M${cx - 34} ${cy - 30} l8 8 l8 -8 l8 8 l8 -8" fill="none" stroke="${c.motif}" stroke-width="2"/>`,
    );
  }

  // Lignes de séparation pointillées
  const dots = [];
  for (let x = 4; x < size; x += 8) dots.push(`<circle cx="${x}" cy="${h}" r="1.8" fill="${c.motif}" opacity=".8"/>`);
  out.push(dots.join(''));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${c.bg}"/>${out.join('')}</svg>`;
}

// ─── Bogolan (Mali) ──────────────────────────────────────────────────────────
// Terre, néré et craie : chevrons, croix de Saint-André et damiers.
export function bogolanTile(c, size = 160) {
  const h = size / 2;
  const q = size / 4;
  const out = [];

  for (let y = 0; y < 2; y += 1) {
    for (let x = 0; x < 2; x += 1) {
      const cx = q + x * h;
      const cy = q + y * h;
      if ((x + y) % 2 === 0) {
        // Damier de croix
        out.push(
          `<path d="M${cx - 24} ${cy - 24} l48 48 M${cx + 24} ${cy - 24} l-48 48" stroke="${c.motif}" stroke-width="5" stroke-linecap="round"/>`,
          `<rect x="${cx - 30}" y="${cy - 30}" width="60" height="60" fill="none" stroke="${c.motif}" stroke-width="3"/>`,
        );
      } else {
        // Chevron + pointillés
        out.push(
          `<path d="M${cx - 28} ${cy + 14} l14 -28 l14 28 l14 -28 l14 28" fill="none" stroke="${c.motif}" stroke-width="5" stroke-linejoin="round"/>`,
          `<path d="M${cx - 28} ${cy + 28} l14 -28 l14 28 l14 -28 l14 28" fill="none" stroke="${c.accent}" stroke-width="3" stroke-linejoin="round" opacity=".85"/>`,
        );
      }
    }
  }
  out.push(`<path d="M0 ${h} H${size}" stroke="${c.accent}" stroke-width="2" stroke-dasharray="6 6"/>`);
  out.push(`<path d="M0 0 H${size}" stroke="${c.accent}" stroke-width="2" stroke-dasharray="6 6"/>`);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${c.bg}"/>${out.join('')}</svg>`;
}

// ─── Or Asante ───────────────────────────────────────────────────────────────
// Noir profond, résille d'or et losanges pleins : esprit royal Ashanti.
export function asanteTile(c, size = 120) {
  const out = [];
  out.push(
    `<path d="M0 0 L${size} ${size} M${size} 0 L0 ${size}" stroke="${c.motif}" stroke-width="1" opacity=".45"/>`,
    `<path d="M${size / 2} 0 V${size} M0 ${size / 2} H${size}" stroke="${c.motif}" stroke-width="1" opacity=".28"/>`,
  );
  out.push(`<rect x="${size / 2 - 13}" y="${size / 2 - 13}" width="26" height="26" transform="rotate(45 ${size / 2} ${size / 2})" fill="${c.motif}"/>`);
  for (const [x, y] of [[0, 0], [size, 0], [0, size], [size, size]]) {
    out.push(`<circle cx="${x}" cy="${y}" r="5" fill="${c.accent}"/>`);
    out.push(`<circle cx="${x}" cy="${y}" r="11" fill="none" stroke="${c.motif}" stroke-width="1" opacity=".6"/>`);
  }
  // Petits groupes de 4 points (symbole de la communauté)
  for (const [x, y] of [[size / 2, size / 4], [size / 4, (size * 3) / 4], [(size * 3) / 4, (size * 3) / 4]]) {
    for (const [dx, dy] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) {
      out.push(`<circle cx="${x + dx}" cy="${y + dy}" r="2.2" fill="${c.motif}" opacity=".8"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${c.bg}"/>${out.join('')}</svg>`;
}

// ─── Savane claire ───────────────────────────────────────────────────────────
// Écailles / feuilles et petits soleils, très doux, esprit bien-être nature.
export function savannaTile(c, size = 120) {
  const out = [];
  const r = size / 4;
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const cx = col * r * 2 + (row % 2 ? r : 0);
      const cy = row * r + r / 2;
      out.push(`<path d="M${cx - r} ${cy} a${r} ${r} 0 0 1 ${r * 2} 0" fill="none" stroke="${c.motif}" stroke-width="1.6" opacity=".65"/>`);
      out.push(`<circle cx="${cx}" cy="${cy - r / 2}" r="1.6" fill="${c.accent}" opacity=".8"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${c.bg}"/>${out.join('')}</svg>`;
}

// ─── Horizon corporate ───────────────────────────────────────────────────────
// Trame technique très claire : cadrillage fin, rien de distrayant.
export function corporateTile(c, size = 80) {
  const out = [
    `<path d="M0 0 H${size} M0 0 V${size}" stroke="${c.motif}" stroke-width="1"/>`,
    `<path d="M0 ${size / 2} H${size} M${size / 2} 0 V${size}" stroke="${c.motif}" stroke-width=".6" opacity=".55"/>`,
    `<circle cx="${size}" cy="${size}" r="2" fill="${c.accent}"/>`,
    `<path d="M0 ${size} L${size} 0" stroke="${c.accent}" stroke-width=".8" opacity=".35"/>`,
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${c.bg}"/>${out.join('')}</svg>`;
}

// ─── Nuit astrale ────────────────────────────────────────────────────────────
// Ciel nocturne : constellation, croissant et poussière d'étoiles.
export function astralTile(c, size = 200) {
  const rand = rng(20240917);
  const out = [];
  for (let i = 0; i < 46; i += 1) {
    const x = (rand() * size).toFixed(1);
    const y = (rand() * size).toFixed(1);
    const r = (0.6 + rand() * 1.9).toFixed(2);
    out.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${c.motif}" opacity="${(0.25 + rand() * 0.7).toFixed(2)}"/>`);
  }
  // Constellation
  out.push(
    `<path d="M28 140 L64 96 L112 118 L156 62 L184 88" fill="none" stroke="${c.accent}" stroke-width="1" opacity=".55" stroke-dasharray="3 4"/>`,
    `<circle cx="64" cy="96" r="3" fill="${c.accent}"/><circle cx="112" cy="118" r="2.4" fill="${c.accent}"/><circle cx="156" cy="62" r="3.4" fill="${c.accent}"/>`,
  );
  // Croissant (deux cercles superposés, le second dans la couleur de fond)
  out.push(`<circle cx="42" cy="44" r="13" fill="${c.motif}" opacity=".9"/>`);
  out.push(`<circle cx="49" cy="40" r="12" fill="${c.bg}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" fill="${c.bg}"/>${out.join('')}</svg>`;
}

/** Table des motifs disponibles. */
export const PATTERNS = {
  ndop: ndopTile,
  bogolan: bogolanTile,
  asante: asanteTile,
  savanna: savannaTile,
  corporate: corporateTile,
  astral: astralTile,
};

// ─── Frises (bandeaux décoratifs haut / bas) ─────────────────────────────────
export function friezeTile(c, kind = 'dots', size = 28) {
  const h = 14;
  const body = {
    dots: `<circle cx="${size / 2}" cy="${h / 2}" r="2.6" fill="${c.motif}"/><path d="M0 ${h / 2} H${size}" stroke="${c.accent}" stroke-width="1" stroke-dasharray="4 5"/>`,
    chevron: `<path d="M0 ${h - 3} l7 -8 l7 8 l7 -8 l7 8" fill="none" stroke="${c.motif}" stroke-width="2.4"/>`,
    line: `<path d="M0 ${h / 2} H${size}" stroke="${c.motif}" stroke-width="2"/><circle cx="${size / 2}" cy="${h / 2}" r="4" fill="${c.accent}"/>`,
    none: '',
  }[kind] || '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${h}" viewBox="0 0 ${size} ${h}"><rect width="${size}" height="${h}" fill="${c.bg}"/>${body}</svg>`;
}
