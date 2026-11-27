# BantuCrea Studio — NetArch

**Studio web de conception, de visualisation et d'audit d'architecture réseau d'entreprise.**

On dessine le schéma (glisser-déposer de routeurs, pare-feux, switchs, serveurs, bornes Wi-Fi…),
on délimite les zones (Internet, DMZ, LAN, serveurs, invités, IoT/Vidéo), on câble les liaisons,
puis l'application **analyse la sécurité et la cohérence du plan** : adressage, segmentation,
exposition de services, politique de filtrage, résilience.

Tout fonctionne **dans le navigateur** : aucune donnée ne quitte la machine, aucun backend requis.

---

## Démarrage

Depuis la racine du dépôt :

```bash
npm install        # une seule dépendance : jsdom (tests)
npm run netarch    # sert NetArch sur http://localhost:3000
```

Puis ouvrir <http://localhost:3000>. `netarch/server.js` est un serveur statique **sans aucune
dépendance** (Node ≥ 18) ; n'importe quel hébergeur statique (GitHub Pages, Netlify, Nginx, S3…)
convient aussi : il suffit de publier le dossier `netarch/public/`.

```bash
npm test           # 60 tests (moteur réseau, audit, front-end complet via jsdom)
```

---

## Ce que l'on peut faire

### Concevoir
- **26 équipements** répartis en 7 familles : bordure/externe, sécurité, réseau & distribution,
  serveurs & données, sans-fil, postes & objets, sites & énergie. Icônes SVG dessinées à la main.
- **Zones / VLAN** : rectangles colorés redimensionnables, chacun portant son préfixe CIDR et son VLAN.
  Des formulaires permettent de créer des réseaux nommés depuis le projet ou le calculateur d’adressage.
- **Inventaire guidé** : ajoutez depuis un formulaire un équipement nommé, son type, son IP, son réseau
  et son point de raccordement ; une liaison est dessinée automatiquement et l’inventaire reste consultable.
  Si la zone n’a plus d’espace libre, l’ajout est refusé avec une indication pour éviter de chevaucher un autre réseau.
- **Liaisons typées** : choisissez d’abord le support dans le sélecteur au-dessus du schéma
  (cuivre, fibre multimode/monomode, Wi-Fi, VPN ou WAN spécialisé), puis tirez le petit cercle
  d’un équipement vers l’autre. Le support choisi s’applique à la nouvelle liaison et reste
  modifiable dans Propriétés ; le mode VLAN access/trunk est configuré séparément. Les flux
  s’animent sur les liaisons actives.
- Canvas infini : panoramique, zoom molette, aimantage à la grille, sélection multiple,
  annulation/rétablissement illimité (60 niveaux), sauvegarde automatique locale.
- **3 modèles prêts à l'emploi** : PME 40 postes avec DMZ filtrée, multi-sites en VPN IPsec,
  et un schéma volontairement non conforme pour démontrer l'audit.
- Réorganisation automatique : disposition par zones, arborescence hiérarchique, ajustement des zones.

### Vérifier
- **Calculateur d'adressage** IPv4 (réseau, masque, masque générique, diffusion, plage d'hôtes,
  adresses utiles, classe, portée publique/privée) et **découpage VLSM**. IPv6 : validation,
  compression RFC 5952 et adresse réseau d'un préfixe.
- **Politique de filtrage** par pare-feu : règles ordonnées source → destination → service,
  autoriser/refuser, activables individuellement, **refus par défaut** en fin de politique.
- **Analyseur de trajet** : on choisit une source, une destination et un service — l'application
  calcule le chemin réel dans le schéma et indique où le flux passe et où il est bloqué.
- **Scénarios datés** : renseignez le type d’environnement, le site et la date/heure, puis planifiez
  les périodes d’activité ou d’arrêt de chaque équipement et liaison. Le simulateur applique ces
  plages (début inclus, fin exclue) à la date choisie ; en dehors d’une plage, l’état normal s’applique.
- **Supports de liaison configurables** : cuivre Ethernet, fibre multimode/monomode, Wi-Fi, WAN ou
  tunnel VPN logique. Chaque support explique sa portée ou ses contraintes et ses implications de
  sécurité. Configurez aussi débit nominal, VLAN access/trunk, MTU, latence, disponibilité et protection
  documentée. Le modèle distingue les VLAN 802.1Q du câble ; ces paramètres ne configurent aucun appareil réel.
- **Inspection d’équipement** : double-cliquez un équipement pour voir son adressage, interface, voisins,
  services déclarés, routes et constats d’audit. Le panneau Propriétés permet de modifier l’IP, préfixe,
  passerelle, DNS, interface, système et services simulés (`tcp/443, udp/53`).
- **Détails de trafic simulé** : après un test dans le Laboratoire, le double-clic affiche les étapes,
  décisions des pare-feu, support des liaisons et service demandé. Les ports/services affichés sont ceux
  déclarés dans la maquette : aucun scan, capture ou paquet n’est effectué.
- **Audit noté /100** couvrant 14 familles de constats (voir ci-dessous), chaque constat étant
  cliquable pour centrer l'équipement concerné.
- **Tests de sécurité simulés** : lancez un contrôle de configuration sur le schéma complet ou un
  équipement. Il analyse uniquement la maquette locale (segmentation, adressage, exposition, filtrage,
  résilience) : aucun scan ni exploitation réelle n’est lancé.
- **Plan d’adressage enrichi** : détails CIDR IPv4, validation d’une passerelle, découpage et table
  regroupée des routes statiques avec vérification du prochain saut.
- **Rappels de formules** : masque, diffusion, bits hôte, nombre de sous-réseaux et sélection de route.

### Livrer
- Export **PNG** (×2), **SVG** vectoriel autonome, **JSON** réimportable,
  et **rapport Markdown** complet (vue d'ensemble, inventaire, liaisons, politique de filtrage,
  audit, contexte et disponibilités planifiées).
- **Enregistrer** conserve le projet dans le navigateur et ouvre son rapport visuel en pages dédiées :
  synthèse, adressage et routes, équipements, puis audit. Les textes et tableaux sont lisibles sur mobile
  comme sur ordinateur. Téléchargez le rapport HTML autonome ou imprimez-le / enregistrez-le en PDF ;
  l’impression réunit toutes les pages du rapport.
- Le nom d’auteur par défaut des nouveaux projets est **NTACE** ; il apparaît dans les exports.

---

## Règles d'audit

| # | Contrôle | Gravité |
|---|---|---|
| 1 | Équipement raccordé à rien | moyenne |
| 2 | Adresse IP dupliquée | **critique** |
| 3 | Adresse hors du préfixe de sa zone | élevée |
| 4 | Adresse réseau ou de diffusion attribuée à un hôte | élevée |
| 5 | Adresse IPv4/IPv6 invalide | élevée |
| 6 | Préfixe de zone invalide | moyenne |
| 7 | Chevauchement d'adressage entre deux zones | élevée |
| 8 | Aucun pare-feu entre le réseau et l'extérieur | **critique** |
| 9 | Pare-feu sans règle / règle « tout vers tout » | moyenne / élevée |
| 10 | Service sensible (SSH, RDP, SMB, Telnet, FTP, SGBD) joignable sans filtrage | **critique** |
| 11 | Borne Wi-Fi sans VLAN dédié, ou dans le VLAN des serveurs | moyenne / élevée |
| 12 | Objets IoT / caméras non segmentés | moyenne |
| 13 | Liaison d'infrastructure sans redondance (arêtes critiques du graphe, algorithme de Tarjan) | moyenne |
| 14 | Îlots déconnectés · deux zones câblées en direct sans filtrage | moyenne / élevée |

Le score part de 100 et retire 100 points par constat critique, 40 par élevé, 12 par moyen, 3 par faible.

---

## Raccourcis

| Touche | Action |
|---|---|
| `Ctrl+Z` / `Ctrl+Y` | Annuler / rétablir |
| `Ctrl+D` | Dupliquer l'équipement sélectionné |
| `Ctrl+S` | Enregistrer dans le navigateur |
| `Ctrl+A`, `F` | Cadrer le schéma |
| `+` / `-` | Zoom |
| `Suppr` | Supprimer la sélection |
| `Maj` + glisser | Sélection multiple |
| `Échap` | Annuler le placement en cours |
| Flèches (`Maj` = ×4) | Déplacer l'équipement sélectionné |

---

## Organisation du code

```
netarch/
  server.js            Serveur statique (0 dépendance, anti path-traversal)
  public/
    index.html         Structure de l'interface
    styles/app.css     Thème sombre du studio
    js/
      app.js           Point d'entrée, barre d'outils, menus, autosauvegarde
      state.js         État du projet, historique, persistance locale
      devices.js       Catalogue des 26 équipements + icônes SVG
      render.js        Moteur de rendu SVG (zones, liaisons, nœuds, pan/zoom)
      interactions.js  Glisser-déposer, création de liaisons, clavier
      panels.js        Palette, inspecteur, pare-feu, adressage, audit
      layout.js        Dispositions automatiques
      export.js        PNG, SVG, JSON, rapport Markdown
      net.js           Moteur IPv4/IPv6 (pur, testé)
      audit.js         Graphe + moteur d'audit (pur, testé)
      presets.js       Architectures d'exemple
  test/
    net.test.js        12 scénarios — calcul d'adressage IPv4/IPv6
    audit.test.js      35 scénarios — graphe, pare-feu, analyse de trajet, audit, modèles
    ui.test.js         13 scénarios — front-end complet exécuté dans jsdom
```

`net.js` et `audit.js` sont des modules purs, sans DOM : ils sont testés directement sous Node.
`ui.test.js` charge `netarch/public/index.html` dans jsdom, exécute réellement `app.js` et vérifie
le rendu SVG, les panneaux, l'historique et les exports.

---

## Choix techniques

- **Aucune dépendance d'exécution.** Pas de framework, pas de build : du HTML, du CSS et des modules
  ES natifs. L'application se copie sur une clé USB et s'ouvre directement.
- **jsdom** est la seule dépendance, de développement, pour tester l'interface.
- **Rendu SVG différentiel** : chaque élément est mis en cache par identifiant et n'est reconstruit
  que si sa signature visuelle change — le glisser-déposer reste fluide à 100+ équipements.
- **Sécurité** : aucun appel réseau, aucune télémétrie, échappement HTML de toutes les saisies
  utilisateur avant injection dans le DOM, et le serveur statique refuse les traversées de chemin.

---

## Licence

MIT
