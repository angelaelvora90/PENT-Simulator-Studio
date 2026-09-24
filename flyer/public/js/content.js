// ─────────────────────────────────────────────────────────────────────────────
// content.js — Contenu par défaut du flyer + bibliothèque de pictogrammes.
// Tout est éditable depuis le panneau de gauche et sauvegardé dans le navigateur.
// ─────────────────────────────────────────────────────────────────────────────

/** Pictogrammes SVG (stroke = currentColor) pour les blocs de prestations. */
export const ICONS = {
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18"/><circle cx="12" cy="12" r="3.2"/>',
  heart: '<path d="M12 20s-7-4.4-7-9.4A4.1 4.1 0 0 1 12 7.6 4.1 4.1 0 0 1 19 10.6c0 5-7 9.4-7 9.4Z"/><path d="M4 13h3l1.6-3 2 6 1.8-3h6"/>',
  star: '<path d="M12 3.5l2.4 5.2 5.6.7-4.1 3.9 1 5.6-4.9-2.8-4.9 2.8 1-5.6L4 9.4l5.6-.7L12 3.5Z"/>',
  moon: '<path d="M20 14.5A8.2 8.2 0 1 1 10 4a6.6 6.6 0 0 0 10 10.5Z"/><path d="M17 4.5v3M15.5 6h3"/>',
  group: '<circle cx="9" cy="8.5" r="3.2"/><circle cx="16.5" cy="9.5" r="2.4"/><path d="M3.5 19.5c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6"/><path d="M15 14.6c2.5.2 4.2 1.8 4.7 4.4"/>',
  leaf: '<path d="M5 19c0-7 5-12 14-12 0 9-5 13-11 13H5Z"/><path d="M5 19c4-4 7-6.5 11-8.5"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>',
  lotus: '<path d="M12 4c2.4 2.6 3.6 5 3.6 7.2 0 2.2-1.5 4-3.6 5.4-2.1-1.4-3.6-3.2-3.6-5.4C8.4 9 9.6 6.6 12 4Z"/><path d="M4.2 11c3.3.2 5.6 1.5 7.8 4.6 2.2-3.1 4.5-4.4 7.8-4.6-1 3.4-3.4 6-7.8 7.6C7.6 17 5.2 14.4 4.2 11Z"/>',
  candle: '<path d="M9.5 21h5"/><path d="M8.8 18h6.4c0-6 .6-8.4 2-10.4-2.6-1-4.8-.6-6.4.4C9.2 9.4 8.6 12 8.8 18Z"/><path d="M12 9.6c-1.4 1.6-1.6 4-.6 5.4.6-1.8 1.2-3.4.6-5.4Z"/><path d="M12 3.5v3"/>',
  hands: '<path d="M3 14.5c1.6-1.4 2.8-1 4 .4l1.6 1.8V9.6a1.6 1.6 0 0 1 3.2 0v4.2V6.4a1.6 1.6 0 0 1 3.2 0v7.4V9.6a1.6 1.6 0 0 1 3.2 0V17c0 3.2-1.8 5.4-5 5.4-2.6 0-4.4-1-6.6-3.4l-3.6-3.6Z"/>',
  feather: '<path d="M19 5a5 5 0 0 0-7 .4L6.6 11c-1.6 1.6-1.8 4-.5 5.3 1.3 1.3 3.7 1.1 5.3-.5l5.6-5.4A5 5 0 0 0 19 5Z"/><path d="M5 20l5-5"/><path d="M13.5 8.5h4"/>',
  arrow: '<path d="M5 15c3.5 1.2 7 .9 10.5-1.4"/><path d="M12 4.5c2.6 3.4 2.4 8-.5 9.6"/><path d="M19 20l-3.6-1.2L14 22"/>',
};

export const ICON_KEYS = Object.keys(ICONS);

export function iconSvg(key) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[key] || ICONS.spark}</svg>`;
}

/** Contenu initial : remplace-le par le tien, tout est éditable dans l'interface. */
export const DEFAULT_CONTENT = {
  brand: 'BANTUCREA STUDIO',
  tagline: 'Développement personnel · Accompagnement thérapeutique · Spiritualité',
  badge: 'Nouvelle saison 2026',
  kicker: 'Retrouve ton axe intérieur',
  title: 'Chemins intérieurs',
  subtitle: 'Un espace sûr pour te reconstruire, grandir et rayonner',
  lead: "Je t'accompagne avec douceur et exigence sur le chemin de ta transformation : séances individuelles, soin thérapeutique, objets rituels et cercles de parole.",
  servicesTitle: 'Nos accompagnements',
  services: [
    { icon: 'spark', title: 'Développement personnel', text: "Clarifie tes objectifs, lève tes blocages et bâtis une routine qui te ressemble vraiment." },
    { icon: 'hands', title: 'Accompagnement thérapeutique', text: 'Un espace d’écoute pour traverser tes épreuves et retrouver un ancrage durable.' },
    { icon: 'lotus', title: 'Boutique spirituelle', text: 'Encens, pierres, bougies, tisanes et rituels choisis pour soutenir ta pratique quotidienne.' },
    { icon: 'group', title: 'Groupe d’accompagnement', text: 'Cercles de parole et ateliers collectifs : avance porté par l’énergie du groupe.' },
  ],
  ctaTitle: 'Premier rendez-vous offert',
  ctaText: '20 minutes pour faire connaissance, poser ton intention et choisir le format qui te convient.',
  ctaButton: 'Réserver ma séance',
  phone: '+237 6XX XXX XXX',
  email: 'contact@bantucrea.studio',
  web: 'www.bantucrea.studio',
  place: 'Douala, Cameroun — présentiel & visio',
  note: 'Sur rendez-vous · Forfaits mensuels · Paiement en plusieurs fois possible',
};

/** Champs de l'éditeur : [clé du contenu, libellé, type]. */
export const FIELDS = [
  { group: 'En-tête', items: [
    { key: 'brand', label: 'Nom / marque', type: 'text' },
    { key: 'tagline', label: 'Signature', type: 'text' },
    { key: 'badge', label: 'Badge / pastille', type: 'text' },
  ] },
  { group: 'Bandeau principal', items: [
    { key: 'kicker', label: 'Surtitre', type: 'text' },
    { key: 'title', label: 'Titre principal', type: 'text' },
    { key: 'subtitle', label: 'Sous-titre', type: 'textarea' },
    { key: 'lead', label: 'Chapô', type: 'textarea' },
  ] },
  { group: 'Prestations', items: [
    { key: 'servicesTitle', label: 'Titre de la section', type: 'text' },
  ] },
  { group: 'Appel à l’action', items: [
    { key: 'ctaTitle', label: 'Titre', type: 'text' },
    { key: 'ctaText', label: 'Texte', type: 'textarea' },
    { key: 'ctaButton', label: 'Bouton', type: 'text' },
  ] },
  { group: 'Contact', items: [
    { key: 'phone', label: 'Téléphone', type: 'text' },
    { key: 'email', label: 'E-mail', type: 'text' },
    { key: 'web', label: 'Site web', type: 'text' },
    { key: 'place', label: 'Lieu', type: 'text' },
    { key: 'note', label: 'Mention', type: 'text' },
  ] },
];
