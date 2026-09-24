# BantuCrea Studio — Studio de flyers

Un studio web **sans dépendance** (HTML + CSS + JS natifs) qui produit **6 maquettes de flyer
complètement différentes** à partir d'**une seule et même structure** :

1. en-tête (emblème généré, nom, signature, pastille)
2. bandeau héros (surtitre, titre, sous-titre, chapô)
3. **4 prestations** (pictogramme + titre + texte)
4. appel à l'action (titre, texte, bouton)
5. pied de page (téléphone, e-mail, site, lieu + mention)

Le contenu est entièrement éditable, sauvegardé dans le navigateur, et chaque maquette
s'exporte en **PDF (impression)**, **PNG 300 dpi**, **HTML autonome** ou **projet JSON**.

## Démarrage

```bash
npm run flyer        # http://localhost:3002
```

Aucune dépendance à installer : `flyer/server.js` est un serveur statique de 70 lignes.
Le dossier `flyer/public/` peut aussi être publié tel quel sur n'importe quel hébergeur statique.

## Les 6 thèmes

| # | Thème | Ambiance | Motif de fond | Typo titre |
|---|-------|----------|---------------|------------|
| 1 | **Ndop Royal** | Traditionnel africain (référence) | Losanges concentriques et croix Ndop sur indigo | Playfair Display |
| 2 | **Terre & Bogolan** | Artisanat, matière | Chevrons et croix bogolan sur kraft | Bricolage Grotesque |
| 3 | **Or Asante** | Premium / prestige | Résille d'or sur noir | Cinzel |
| 4 | **Savane Douce** | Nature, bien-être | Écailles et points olive sur sable | Fraunces |
| 5 | **Horizon Corporate** | Professionnel, rassurant | Trame technique très claire | Montserrat |
| 6 | **Nuit Astrale** | Spirituel, mystique | Constellation, croissant, étoiles | Space Grotesk |

Les six partagent **exactement la même structure HTML** : seules les variables CSS
(couleurs, motif, typographies, rayons, finitions) changent. C'est vérifié par un test
automatisé (`flyer/test/flyer.test.js`) qui compare la structure rendue pour chaque thème.

### Garder le style Ndop en fond

La case **« Garder le style Ndop en fond »** remplace le motif du thème actif par le motif
Ndop, tout en conservant la palette du thème : on obtient donc 6 maquettes « version Ndop »
en plus des 6 maquettes d'origine. Deux curseurs règlent la **densité** et l'**opacité** du motif.

## Édition

- **Panneau de gauche** : thème, textes, prestations (ajout / suppression de 2 à 6 blocs,
  12 pictogrammes au choix), réglages et exports.
- **Aperçu** : la page A4 est rendue en temps réel ; le zoom s'ajuste à la fenêtre.
- Tout est conservé dans le `localStorage` du navigateur (clé `bantucrea-flyer-studio-v1`).

## Exports

| Bouton | Résultat |
|--------|----------|
| 🖨 **Imprimer / PDF** | ouvre le dialogue d'impression : choisir « Enregistrer en PDF », **marges : aucune**, « graphiques d'arrière-plan » activé |
| ⬇ **PNG 300 dpi** | image A4 2480 × 3508 px (ou carrée 2480 × 2480). Les polices Google sont remplacées par leurs polices de repli dans le raster |
| ⬇ **HTML autonome** | fichier `.html` unique, rouvrable et imprimable partout |
| ⬇ / ⬆ **JSON** | sauvegarde et recharge un projet complet (contenu + thème + réglages) |

## Ajouter un 7ᵉ thème

1. Ajouter un objet dans `public/js/themes.js` en reprenant **exactement les mêmes clés**
   de `vars` que les autres (le test le vérifie).
2. Éventuellement ajouter un générateur de motif dans `public/js/patterns.js`
   puis l'enregistrer dans `PATTERNS`.
3. Ajouter au besoin une finition `[data-theme='…']` dans `public/styles/flyer.css`
   (filets, coins, halo…) — **sans toucher à la structure**.

## Organisation

```
flyer/
  server.js                     ← serveur statique (port 3002)
  public/index.html             ← coquille du studio
  public/styles/studio.css      ← habillage de l'app (panneau + scène)
  public/styles/flyer.css       ← la maquette : 1 structure, 6 thèmes
  public/js/patterns.js         ← motifs SVG générés (Ndop, bogolan, …)
  public/js/themes.js           ← les 6 thèmes (variables CSS)
  public/js/content.js          ← contenu par défaut + pictogrammes
  public/js/app.js              ← édition, rendu, exports
  test/flyer.test.js            ← 13 tests (node:test + jsdom)
```
