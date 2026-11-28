# BantuCrea Studio — Réseau & Sécurité

Deux applications web complémentaires pour la **conception** et l'**analyse** d'un réseau
d'entreprise. Leur flux d'analyse est local : aucun backend distant n'est utilisé pour traiter
les maquettes ou les fichiers importés.

| | Application | À quoi ça sert | Stack | Doc |
|---|---|---|---|---|
| 🗺️ | **[NetMap Visualizer](netmap.md)** | Transforme un export **XML Nmap** en carte interactive avec constats heuristiques à vérifier | React 18 · Vite · Tailwind · vis-network | [`netmap.md`](netmap.md) |
| 📐 | **[NetArch](netarch/README.md)** | **Studio de conception** : on dessine l'architecture (zones, VLAN, pare-feu) puis l'app applique un **audit de sécurité noté /100** | ES modules natifs · SVG · 0 dépendance | [`netarch/README.md`](netarch/README.md) |

Les deux se complètent : **NetArch** pour concevoir et contrôler la cohérence d'un plan *avant*
déploiement, **NetMap** pour explorer un export de scan autorisé *après* déploiement. La comparaison
entre les deux reste manuelle ; il n'y a pas de synchronisation automatique.

Pour un inventaire détaillé des fonctions, de l'architecture, des limites et des pistes d'évolution,
voir le [rapport complet du projet](RAPPORT_COMPLET_PROJET.md).

### Déployer le site sur Netlify

Le dépôt est configuré pour publier les deux outils comme un site statique unique sur Netlify.
Connectez le dépôt GitHub `angelaelvora90/PENT-Simulator-Studio` à Netlify ; la configuration
`netlify.toml` construit NetMap puis ajoute NetArch sous `/netarch/`.

La commande de build peut aussi être lancée localement :

```bash
npm ci
npm run build:site
```

Le lien public sera fourni par Netlify à la création du site. Le bouton « Concevoir un réseau »
dans NetMap ouvre NetArch. Les projets NetArch sont enregistrés dans le stockage local du
navigateur ; exportez le JSON pour en conserver une copie.

---

## Démarrage

```bash
npm install
```

### NetMap Visualizer — analyser un scan Nmap

```bash
npm run dev        # http://localhost:5173
npm run build      # build de production dans dist/
npm run selftest   # auto-test du parseur et du moteur de risque
```

### NetArch — concevoir et auditer une architecture

```bash
npm run netarch    # http://localhost:3000
npm test           # tests automatisés NetArch
```

NetArch n'a **aucune dépendance d'exécution** : `netarch/server.js` est un serveur statique
de 70 lignes. On peut aussi publier `netarch/public/` sur n'importe quel hébergeur statique.

---

## Organisation du dépôt

```
index.html  src/  vite.config.js  tailwind.config.js   ← NetMap Visualizer (Vite)
public/demo-scan.xml                                   ← jeu de données de démo NetMap
scripts/selftest.mjs                                   ← auto-test NetMap
netmap.md                                              ← documentation NetMap

netarch/                                               ← NetArch (autonome)
  server.js                                            ← serveur statique
  public/{index.html,styles,js}                        ← application
  test/                                                ← tests automatisés
  README.md                                            ← documentation NetArch
```

Les deux applications sont volontairement **indépendantes** : NetArch n'est pas construite par
Vite et n'interfère pas avec le dossier `public/` de NetMap.

---

## Licence

MIT
