# Rapport détaillé — BantuCrea Studio

**Date :** 28 novembre 2026
**Auteur du projet :** NTACE
**Périmètre :** NetMap Visualizer et NetArch
**Nature du document :** inventaire fonctionnel et technique du code présent dans le dépôt

---

## 1. Résumé exécutif

BantuCrea Studio réunit deux outils web complémentaires consacrés aux réseaux :

- **NetArch** sert à concevoir une architecture, renseigner ses équipements et ses liaisons,
  puis vérifier les propriétés du modèle par des calculs et des simulations locales.
- **NetMap Visualizer** sert à examiner des résultats de scan **Nmap déjà exportés en XML** :
  il transforme les hôtes, ports et informations de service du fichier en une carte consultable.

Le parcours d'ensemble est donc : **concevoir un réseau**, **documenter les intentions**,
**analyser un export existant**, **consulter les constats et produire des rapports**.
Les applications sont indépendantes : le dépôt ne contient pas de synchronisation automatique
entre une maquette NetArch et les résultats importés dans NetMap.

### Ce que le projet est

- Une boîte à outils d'apprentissage, de préparation et de documentation réseau.
- Un moyen de rendre les relations entre équipements, zones, VLAN et règles plus visibles.
- Une application locale-first : les fonctions décrites ici travaillent dans le navigateur ou
  analysent des fichiers que l'utilisateur y importe.

### Ce que le projet n'est pas

- Un émulateur complet de matériel Cisco, d'IOS, de Linux ou de pare-feu commerciaux.
- Un scanner réseau intégré ou une console d'administration d'équipements réels.
- Un outil de capture live, d'injection ou d'émission de paquets réseau réels.
- Une certification de sécurité ou un substitut à une validation sur l'infrastructure réelle.

---

## 2. Vue d'ensemble des applications

| Application | Entrée principale | Résultat principal | Utilité |
|---|---|---|---|
| **NetArch** | Une maquette créée par l'utilisateur ou un fichier de projet JSON | Topologie, contrôles, simulations de flux et rapports | Concevoir et expliquer une architecture avant sa réalisation |
| **NetMap Visualizer** | Un ou plusieurs exports XML produits par Nmap | Graphe d'hôtes, ports, services et constats heuristiques | Lire et présenter les données d'un scan autorisé déjà effectué |

### Complémentarité

NetArch répond principalement à la question : **« Que prévoyons-nous de construire et quels flux
devraient être possibles selon notre modèle ? »**

NetMap répond principalement à la question : **« Que décrit cet export de scan concernant les
hôtes et les services observés ? »**

La comparaison entre intention et observation reste actuellement un travail d'analyse de
l'utilisateur : il n'existe pas encore d'import direct de la maquette NetArch dans NetMap, de
différentiel de conformité automatique, ni de synchronisation des inventaires.

---

## 3. NetArch — concevoir et simuler une architecture

### 3.1 Construction graphique

Le studio propose un canvas SVG pour placer, déplacer, sélectionner et relier des composants.
Le déplacement, le zoom, le cadrage, l'aimantation à la grille, la sélection multiple,
l'annulation et le rétablissement rendent possible la construction progressive d'un schéma.
Des dispositions automatiques aident à ranger les éléments et à ajuster les zones.

Le catalogue comporte 26 types d'équipement organisés en familles :

- **Bordure et externe :** Internet/WAN, cloud/SaaS, site distant.
- **Sécurité :** pare-feu, proxy, bastion, passerelle VPN.
- **Réseau et distribution :** routeur, switch d'accès, switch L3, répartiteur de charge.
- **Serveurs et données :** serveur, machine virtuelle, NAS, base de données, DNS,
  contrôleur d'annuaire, serveur de messagerie.
- **Sans-fil :** point d'accès Wi-Fi.
- **Postes et objets :** ordinateur, portable, téléphone, imprimante, caméra et objet IoT.
- **Sites et énergie :** site et onduleur.

Chaque élément peut être nommé et documenté. Un formulaire permet aussi de choisir un type,
une zone, une adresse et un équipement parent ; le nouvel équipement est placé dans la zone
et connecté au parent lorsque l'espace le permet.

### 3.2 Zones, sous-réseaux et VLAN

Les zones sont des surfaces identifiées et redimensionnables, associables à un nom, une couleur,
un préfixe CIDR et un VLAN. Elles représentent par exemple un LAN, une DMZ, un réseau serveur,
un réseau invité ou une zone IoT.

Les formulaires et le calculateur d'adressage permettent de :

- créer des zones nommées ;
- affecter un équipement à une zone ;
- visualiser les réseaux et leurs équipements ;
- contrôler le chevauchement de plages dans les formulaires ;
- calculer les informations usuelles d'un sous-réseau ;
- attribuer une adresse libre suivante à partir des adresses recensées.

Une zone graphique représente une intention dans le schéma ; elle ne crée pas de VLAN ou de
sous-réseau sur un switch réel.

### 3.3 Modélisation des liaisons

Les liaisons représentent des connexions entre nœuds. Les supports disponibles sont :

- Ethernet cuivre (RJ45) ;
- fibre multimode ;
- fibre monomode ;
- Wi-Fi ;
- tunnel VPN logique ;
- liaison WAN ou série spécialisée.

Une liaison peut documenter son débit nominal, son état, sa MTU, une latence aller simple,
des plages de disponibilité, une note et une protection prévue. Le choix du support explique
ses contraintes générales et ses implications de sécurité.

Le mode VLAN est indépendant du support :

- **Access** décrit un VLAN associé à la liaison.
- **Trunk 802.1Q** décrit le transport de VLAN ; une liste permet de limiter les VLAN autorisés.

Ces champs décrivent le modèle seulement. Le débit, la latence et la disponibilité ne sont pas
mesurés sur une ligne physique. Les sélections de sécurité (par exemple WPA2/WPA3, IPsec,
MACsec ou TLS selon le support) sont des annotations : elles n'activent ni chiffrement ni
négociation cryptographique.

### 3.4 Configuration d'un équipement

Le panneau Propriétés permet notamment de renseigner :

- nom, type, modèle, système d'exploitation et notes ;
- adresse IP, préfixe, VLAN, interface principale et adresse MAC ;
- passerelle et serveur DNS ;
- état actif, dégradé ou hors service ;
- plages temporelles d'activité ou d'arrêt ;
- services déclarés, au format `tcp/443` ou `udp/53` ;
- ports historiques exposés utilisés par certains contrôles d'audit ;
- routes statiques sur les routeurs et switches L3 ;
- règles sur les équipements pare-feu.

Les services déclarés sont un inventaire saisi par l'utilisateur. Ils ne sont pas découverts par
un scan. L'adresse MAC et les interfaces sont également documentaires ; elles ne sont pas lues
sur une carte réseau ni sur un appareil.

### 3.5 Fiche détaillée au double-clic

Un double-clic sur un équipement ouvre une fiche avec plusieurs sections :

1. **Vue d'ensemble :** état, voisins, configuration d'adressage, système et liaisons.
2. **Configuration :** routes, règles, paramètres enregistrés et accès rapide aux propriétés.
3. **Trafic simulé :** dernier flux simulé pertinent, étapes parcourues, décisions des pare-feu
   et paramètres documentés des liaisons.
4. **Sécurité / audit :** constats de la maquette associés à l'équipement.

La fiche précise lorsque des informations sont non renseignées et rappelle que les ports et
services ne sont pas confirmés sur une machine réelle.

### 3.6 Simulations de flux

Le laboratoire permet de choisir une source, une destination, un service et un scénario daté,
puis de calculer le chemin décrit par le graphe. Les tests proposés comprennent notamment
ping pédagogique, traceroute pédagogique et vérification d'un service.

Le moteur prend en compte des éléments du modèle tels que :

- connexité et état des liens et des équipements ;
- adresses IP et appartenance à une plage de zone ;
- VLAN et présence d'un équipement de couche 3 pour le routage inter-VLAN ;
- routes statiques, sélection par préfixe le plus long et voisin de prochain saut ;
- règles ordonnées des pare-feu, service demandé et refus par défaut ;
- plages de disponibilité aux dates indiquées ;
- services TCP/UDP déclarés sur la destination.

Le résultat est une décision calculée à partir des données saisies. Il ne contient pas une capture,
ne mesure pas un aller-retour réel et n'émet aucun paquet.

### 3.7 Routage et terminal pédagogique

Les routeurs et switches L3 peuvent porter une table de routes statiques avec destination,
prochain saut et métrique. Le prochain saut doit correspondre à un voisin actif directement
connecté dans la maquette.

Un terminal de style IOS prend en charge un sous-ensemble pédagogique : modes utilisateur,
privilégié et configuration, consultation de routes et de configuration, changement de nom
et ajout, mise à jour ou retrait de routes statiques. Il ne s'agit pas d'IOS complet et il n'y a
aucune connexion à un équipement Cisco ou à un système d'exploitation.

### 3.8 Calculateur d'adressage

Le moteur fournit des opérations d'adressage IPv4 et IPv6, dont :

- conversion IPv4 en entier et inverse ;
- vérification de masque contigu et conversion masque/préfixe ;
- informations CIDR IPv4 : réseau, masque, masque générique, diffusion, plage et capacité ;
- détection de plages privées usuelles ;
- appartenance et chevauchement de préfixes ;
- découpage de sous-réseau et recherche d'une adresse libre ;
- validation, expansion et compression IPv6.

Les formules affichées sont des aides de compréhension. Les cas limites et conventions doivent
toujours être vérifiés au regard du plan d'adressage réel.

### 3.9 Audit de configuration de la maquette

L'audit produit un score et des constats classés par gravité. Il examine notamment :

- équipements isolés, îlots séparés et liaisons d'infrastructure sans redondance ;
- IP en doublon, invalides, hors zone ou correspondant à l'adresse réseau/diffusion ;
- passerelles invalides ou hors zone et préfixes de zone invalides ou chevauchants ;
- présence d'une protection en bordure, règles absentes ou trop permissives ;
- exposition déclarée de services sensibles sans traversée par un pare-feu ;
- segmentation des points d'accès Wi-Fi, caméras et objets IoT ;
- déclaration de services invalide, protection de liaisons Wi-Fi/VPN non documentée et trunks
  VLAN non restreints.

Les constats sont des vérifications de cohérence et des heuristiques sur les champs de la
maquette. Ils ne prouvent pas qu'un service réel est accessible ou vulnérable, et un score élevé
ne constitue pas une certification.

### 3.10 Persistance et livrables

NetArch conserve le projet dans le stockage local du navigateur et l'enregistre automatiquement
après modification. Le projet peut être exporté/importé en JSON. Les livrables comprennent :

- PNG et SVG du schéma ;
- rapport Markdown ;
- rapport HTML autonome à pages navigables ;
- impression du rapport vers une imprimante ou un PDF.

Le rapport couvre la synthèse, la topologie, l'adressage, les routes, l'inventaire et l'audit.
L'auteur par défaut des projets est **NTACE**.

---

## 4. NetMap Visualizer — analyser un export existant

### 4.1 Import et parsing

NetMap accepte des exports XML Nmap. Le contenu est lu localement, traité dans un Web Worker
pour éviter de bloquer l'interface et peut être fusionné avec d'autres fichiers importés au cours
de la session. Le dépôt fournit aussi un scan de démonstration.

NetMap ne lance pas Nmap lui-même : il ne découvre aucun hôte. Il analyse seulement les données
présentes dans le fichier donné par l'utilisateur.

### 4.2 Carte topologique et inspection

Les hôtes sont représentés dans un graphe interactif qui peut être zoomé, déplacé et regroupé
visuellement par sous-réseau. Les catégories d'équipement et des indices topologiques
(passerelles, routes ou traceroutes lorsqu'ils figurent dans les données) contribuent à la
présentation.

La fiche d'un hôte présente les informations disponibles dans l'export, par exemple :

- IP, nom DNS complet et adresse MAC/constructeur si connus ;
- système d'exploitation estimé et confiance associée ;
- ports, protocole, état, service et version observés par le scan ;
- scripts de détection présents dans l'export et constats dérivés.

Une valeur absente de l'export ne peut pas être reconstituée par l'application.

### 4.3 Statistiques, recherche et filtres

L'interface permet de parcourir les hôtes, sous-réseaux, ports et catégories de risque. Recherche
plein texte, filtres de ports/services, niveau de risque et mode « hôtes avec constats »
permettent de réduire la carte. Les statistiques servent à repérer les groupes qui méritent une
revue, puis à ouvrir la fiche d'un hôte.

### 4.4 Analyse heuristique et exports

Les règles de risque interprètent certaines signatures de scripts Nmap, versions ou services,
paramètres réputés sensibles et systèmes en fin de vie. Il s'agit d'indices heuristiques calculés
à partir de l'export ; leur exactitude dépend de la qualité, de la date et du périmètre des données.
Un résultat doit être confirmé par une personne qualifiée et par les sources de référence adaptées.

Les résultats filtrés peuvent être exportés sous forme de carte PNG haute définition ou SVG,
d'inventaire CSV, de constats CSV et de rapport JSON.

---

## 5. Comment ces fonctions aident

### Pour apprendre les réseaux

- Le schéma rend visibles les rôles d'un routeur, d'un switch, d'un pare-feu et d'une DMZ.
- Le calculateur permet de manipuler CIDR, plages, masques et capacités sans calcul manuel.
- Les simulations aident à suivre un flux à travers les équipements et à comprendre un refus.
- Le terminal réduit les commandes de routage à un sous-ensemble pédagogique explicable.

### Pour préparer une architecture

- L'inventaire nommé permet d'éviter un schéma fait uniquement d'icônes anonymes.
- Zones, VLAN, liens et routes réunissent les éléments utiles à une première revue de conception.
- Les contrôles détectent tôt des incohérences courantes avant la rédaction d'un plan de mise en œuvre.
- Les rapports facilitent les échanges entre concepteurs, équipes d'exploitation et décideurs.

### Pour examiner des données de scan

- La carte et les filtres rendent un export XML plus facile à parcourir qu'un long fichier brut.
- L'inspecteur rassemble les ports et métadonnées par hôte.
- Les exports d'inventaire et de constats facilitent la préparation d'une revue ou d'un suivi.

### Pour documenter et communiquer

- Les rapports HTML/Markdown, les captures de schéma et les tableaux donnent un support de réunion.
- Les données restent dans le navigateur pour les flux actuels ; cela réduit les transferts vers un
  service distant, sans remplacer la politique de stockage et de protection du poste utilisateur.
- L'auteur **NTACE** permet d'identifier le concepteur sur les projets et rapports NetArch.

---

## 6. Architecture et technologies

### NetArch

- HTML, CSS et modules JavaScript natifs ; rendu différentiel de la topologie en SVG.
- `state.js` gère le projet, l'historique, sa normalisation et le stockage local.
- `devices.js` décrit les types d'équipement et de support.
- `interactions.js` gère le canvas, les gestes et les raccourcis.
- `panels.js` relie formulaires, inspecteur, laboratoire, pare-feu et calculateur.
- `net.js` contient les fonctions d'adressage pures.
- `audit.js` contient l'indexation de graphe, les contrôles et les simulations.
- `device-details.js` met en forme la fiche d'inspection.
- `report.js` génère le rapport visuel HTML.
- `export.js` génère schémas, JSON et Markdown.
- `server.js` sert les fichiers statiques ; il ne joue pas le rôle de contrôleur réseau.

### NetMap Visualizer

- React 18, Vite, Tailwind CSS et `vis-network`.
- `nmapParser.js` transforme le XML en hôtes structurés.
- `nmapParser.worker.js` déporte le parsing hors du thread d'affichage.
- Les modules `classify`, `risk`, `filters`, `graphBuilders` et `exporters` classent, évaluent,
  filtrent et présentent les données.
- Les composants React construisent l'import, les statistiques, la carte, les filtres et la fiche.

### Confidentialité actuelle

Les deux applications sont documentées comme fonctionnant localement : aucun service backend,
télémétrie ou gestionnaire d'équipements n'est prévu dans leur flux nominal. NetMap effectue
toutefois une **requête locale au serveur de développement pour charger son fichier de démo**
lorsqu'on utilise ce bouton ; cela ne correspond pas à l'envoi de données de scan vers un service
d'analyse distant.

NetMap peut afficher des liens vers les fiches CVE de `cve.org`. Ils ne sont ouverts que si
l'utilisateur clique dessus ; cette navigation quitte alors le site de l'application.

Le stockage NetArch est lié au navigateur et au profil utilisateur courant. Une suppression des
données du navigateur peut supprimer le projet ; l'export JSON est recommandé pour une sauvegarde
durable ou un transfert volontaire.

---

## 7. Captures et paquets réseau réels : état et réponse

### État présent

**Aucune des deux applications n'effectue actuellement de capture réseau live ni d'émission de
paquets.** Le laboratoire NetArch simule les décisions du modèle. NetMap importe des exports
Nmap existants ; il ne lance pas de scan et ne se connecte pas à une interface réseau.

### Est-ce possible à l'avenir ?

Techniquement, un produit peut traiter des captures ou générer du trafic de test, mais cela change
fortement le périmètre, les risques et les permissions nécessaires. Une application web seule ne
dispose pas d'un accès portable et ordinaire aux interfaces réseau brutes. Une telle capacité
nécessiterait une intégration locale privilégiée ou un laboratoire contrôlé, avec un risque de
capturer des identifiants, des données personnelles ou des communications sans rapport avec le test.

### Évolution sûre recommandée

1. **Importer une capture déjà obtenue légalement** dans un format documenté, avec analyse locale,
   filtres de confidentialité et avertissement explicite sur les données sensibles.
2. **Démontrer l'échange dans une maquette isolée** : afficher les messages synthétiques et leurs
   étapes, sans émettre de trafic sur le réseau de production ou vers des systèmes tiers.
3. Si un laboratoire avec trafic réel est nécessaire, le concevoir séparément pour des machines
   virtuelles ou conteneurs dédiés, sur des interfaces et cibles explicitement autorisées et
   limitées à l'environnement de test. L'interface devrait échouer de manière fermée si le
   périmètre n'est pas valide.
4. Exiger une procédure d'autorisation, une fenêtre de test, une liste de cibles détenues ou
   autorisées, une journalisation et une durée de conservation définie avant toute expérimentation.

Ce rapport ne décrit pas de mécanisme d'injection ni de capture arbitraire. Il est préférable de
commencer par l'import local de fichiers de capture ou une visualisation de paquets simulés, puis
de valider séparément le besoin et les garanties d'un laboratoire isolé. **Ne pas utiliser les
fonctions de scan ou de capture sur des systèmes ou réseaux sans autorisation explicite.**

---

## 8. Limites et points de vigilance

1. **Les modèles ne sont pas des configurations exécutables.** Il n'y a pas de déploiement
   automatique de VLAN, ACL, routes, tunnels ou interfaces.
2. **Les résultats dépendent de la qualité des données.** Une IP, un service ou une règle manquante
   peut conduire à un diagnostic incomplet.
3. **L'audit est une aide à la revue.** Il ne remplace ni test d'intrusion autorisé, ni analyse
   approfondie, ni validation d'un administrateur réseau.
4. **Les données Nmap sont datées.** Un XML ancien peut ne plus refléter l'état du réseau.
5. **Les signatures de risque peuvent produire faux positifs ou faux négatifs.** Elles indiquent
   des éléments à vérifier et ne prouvent pas une exploitation possible.
6. **Le rapport n'est pas un inventaire central.** Il n'y a pas de comptes, de rôles, de partage
   multi-utilisateur ou de synchronisation serveur.
7. **La sauvegarde locale est fragile.** Les exports JSON doivent être conservés pour une
   restauration durable.
8. **La configuration d'une protection est déclarative.** Sélectionner « IPsec » ou « WPA3 »
   documente une intention ; le produit ne vérifie pas la négociation ou la clé.

---

## 9. Pistes d'évolution recommandées

### Priorité 1 — qualité de la maquette

- Valider les adresses, masques, passerelles, MAC et paramètres de liaison au moment de la saisie.
- Ajouter des profils d'interfaces par type d'équipement et montrer les capacités/limites du modèle.
- Ajouter une comparaison explicite entre deux versions d'un projet.
- Faciliter la sauvegarde, la restauration et l'export complet d'un dossier de projet.

### Priorité 2 — pédagogie et reporting

- Ajouter un glossaire contextuel pour CIDR, VLAN, trunk, MTU, latence, MACsec, WPA et IPsec.
- Présenter pour chaque constat le champ à corriger, le raisonnement et la limite du contrôle.
- Ajouter une vue « intention / résultat simulé » et un journal de scénario réutilisable.
- Permettre l'import local de formats de capture en lecture seule après étude de confidentialité.

### Priorité 3 — laboratoire contrôlé

- Définir un environnement de test séparé, non connecté par défaut au réseau de production.
- Formaliser l'autorisation, le périmètre et les limites avant d'examiner du trafic réel.
- Tester les cas de sécurité, de confidentialité et d'arrêt d'urgence avant toute intégration.
- Éviter les fonctions génériques d'émission vers des hôtes arbitraires.

### Priorité 4 — comparaison et gouvernance

- Créer un format d'échange entre l'inventaire prévu et l'inventaire importé.
- Comparer les écarts sans prétendre transformer une détection heuristique en preuve.
- Ajouter des métadonnées de date, de source, de propriétaire et de périmètre aux rapports.
- Documenter une procédure de revue et de conservation des rapports.

---

## 10. Démarrage, tests et validation

Depuis la racine du dépôt :

```powershell
npm install
npm run dev       # NetMap Visualizer
npm run netarch   # NetArch
npm test          # tests NetArch et services communs du dépôt
npm run build     # build NetMap
npm run selftest  # vérification du pipeline NetMap
```

Au moment de la rédaction, la suite complète exécutée dans cet environnement a réussi avec
**88 tests**, le build de production a réussi et le self-test NetMap a réussi. Le build signale
encore un avertissement non bloquant sur un chunk JavaScript supérieur à 500 kB.

---

## 11. Conclusion

BantuCrea Studio constitue un socle utile pour apprendre, concevoir, examiner des données réseau
et produire une documentation claire. Sa valeur principale est de réunir une maquette visuelle,
des contrôles de cohérence, un laboratoire de flux simulés et un visualiseur d'exports Nmap dans
un même dépôt, tout en gardant les applications séparées.

La prochaine étape la plus responsable n'est pas d'ajouter immédiatement de l'émission ou de la
capture live sans périmètre : elle consiste à renforcer la validation, la sauvegarde et les
explications pédagogiques, puis à évaluer un import local de captures ou un laboratoire
explicitement isolé et autorisé.
