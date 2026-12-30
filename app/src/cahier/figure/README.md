# Figures du Cahier — ajouter une marque

Une marque (Nuage, Barres, Courbe) est répartie en facettes dans son dossier
`app/src/cahier/figure/<marque>/` ; chaque couche a son registre et son
interface mince (ADR-0058, décision 5 « one facet per layer » : [ADR-0058](../../../../docs/adr/0058-operations-de-figure-et-coherence-au-commit.md)).

## Le dossier d'une marque

```
<marque>/
  descripteur.ts       # facette édition
  composition.ts       # facette composition
  rendu.ts             # facette rendu
  persistance.ts       # facette persistance
  Panneau<Marque>.vue  # panneau du dialogue de données (+ sa toile)
  brouillon.ts, modele.ts, types.ts, …  # logique interne de la marque
```

## Les quatre facettes et leur registre

| Facette | Interface / registre | Fichier par marque |
| --- | --- | --- |
| Édition | `operations/descripteurMarque.ts`, `operations/registreMarques.ts` | `<marque>/descripteur.ts` |
| Composition | `core/descripteurCompositionMarque.ts`, `core/registreCompositions.ts` | `<marque>/composition.ts` |
| Rendu | `renduMarque.ts` | `<marque>/rendu.ts` |
| Persistance | `persistanceMarque.ts` | `<marque>/persistance.ts` |

Une nouvelle marque ajoute une entrée dans chaque registre ; un nouveau
Préréglage qui réutilise une marque connue n'ajoute pas de facette.

## Le panneau du dialogue de données

Le dialogue `DataChooser.vue` est un **hôte** (Éditeur de figure, ADR-0062) :
sélecteur de type, brouillon actif, sections **déclarées par la marque**
(`descripteur.sections`, #1666 — Données / Population / Territoire(s) / Couleurs,
puis Axes, Ligne de repère, Éléments, Mise en page, Style selon la marque),
recherche catalogue et commit unique au « Valider » couvrant données et
présentation. La présentation ne vit plus dans un dialogue séparé
(`DialoguePresentationFigure.vue` supprimé en #1666, ADR-0062) : ses blocs
(`miseEnPageStyle.ts`, `axesPresentation.ts`, `couleursPresentation.ts`,
`elementsTexte.ts`, `CouleursPresentationFigure.vue`, `AxePresentationDetail.vue`,
`BlocRepere.vue`) sont devenus les corps des sections de présentation, écrits
dans le même Brouillon par les opérations de figure ; la présence des éléments
de texte et la Mise en page (largeur/hauteur/alignement, attributs du nœud)
sont portées par le brouillon et commises dans les options du « Valider »
(`PresentationFigureBrouillon`), dans le même pas d'annulation. La section
**Couleurs** est unique : le catalogue y choisit le « quoi » (Cellule, Catégorie,
Appartenance, couleur unique) et les rangées de présentation y règlent le
« comment » (couleur du repère, palette/dégradé, couleurs par catégorie). Le
parcours de sélection d'une marque vit dans son panneau `<marque>/Panneau<Marque>.vue` :

- le descripteur d'édition nomme le panneau par son champ `panel` ;
- `panneaux/registre.ts` associe ce nom au composant et à sa fabrique de
  contrôleur (`PANNEAUX`) ;
- `panneaux/contrat.ts` définit l'environnement fourni par l'hôte
  (`EnvironnementPanneau`) et le contrôleur exposé par le panneau
  (`ControleurPanneau`) ; seules les capacités communes sont obligatoires, les
  capacités propres à une marque (axe, filtre par segments, partie de toile,
  sources de Couleur…) sont optionnelles et appelées avec un défaut neutre par
  l'hôte ;
- `panneaux/outils.ts` porte les aides partagées entre panneaux (coordonnées
  initiales, cellule courante du catalogue `celluleCouranteDe`, navigation
  d'onglets de toile, territoires d'un rattachement,
  sélection multiple du catalogue `creerSelectionMultiple` — bascules, compte,
  ordre de sélection et ajout en un changement — que l'hôte affiche pour tout
  panneau exposant `selectionMultiple`, l'état des valeurs du détail
  `creerValeursDetailMulti` partagé par Barres et Courbe, et `creerSelectionCles`
  pour la sélection des segments de la toile de Barres) ;
- `panneaux/selection.ts` porte le modèle de sélection de liste « façon bureau »
  (`creerModeleSelection`, #1578), appelé une seule fois par le catalogue, les
  valeurs d'une coordonnée et la toile : clic simple seul, Ctrl/Cmd bascule,
  Maj étend selon l'ordre fourni en sautant les inéligibles, clic ailleurs
  vide, Espace bascule, Maj+Haut/Bas étend, Entrée ou double-clic commet en un
  changement du brouillon. Les ticks de #1574 restent le geste tactile.
- `toile/` porte les primitives partagées des toiles Barres et Anneaux (#1581) :
  `GroupeControles` et `BoutonToile` (en-têtes), `MenuTerritoireBouton`
  (déclencheur + `MenuTerritoire`), `ChampAlpha`, `LigneSegmentToile` (ligne
  d'une part/segment : nom, valeur, filtre, territoire, alpha, retraits) et
  `NoteCibleToile` (cible du prochain indicateur) ; leurs styles vivent une
  seule fois dans `toile/toile.css`, que chaque primitive, toile et composant
  Territoire importe (Vite déduplique), jamais l'hôte seul.
  L'onglet Territoire(s) partage ses lignes (`territoire/LigneTerritoire`,
  `EnteteGroupeTerritoire`) et un seul gabarit/adaptateur de mode (Barres,
  Anneaux) : une ligne par barre ou par anneau, contrôles de toute la
  barre/anneau et détail repliable par segment/part, les options de marque
  (Développer/Replier, Cercle complet) s'insérant dans le même emplacement.
  Le nom affiché d'un groupe d'anneaux a une seule loi (`nomGroupeAnneau`,
  `anneau/brouillon.ts`) : libellé écrit, sinon premier anneau, sinon
  « Groupe N ».

## Le squelette partagé des dialogues

Les dialogues de figure partagent `dialogue/SqueletteDialogueFigure.vue` : seul `DataChooser.vue` (l'Éditeur, mode `sections`) l'utilise depuis #1666 — le dialogue « Présentation de la figure » (#1608) a été supprimé, ses sections vivent dans l'Éditeur sur le même Brouillon. Il possède, par emplacements :

- l'en-tête : la ligne « Type » (intitulé fourni, contrôles dans le slot `type`) et, hors mode sections, la vraie bande `OngletsDonnees` (prop `onglets`) ; le slot `entete` reçoit le reste de l'en-tête (le niveau du dialogue Données) ;
- le mode `sections` (#1663, l'Éditeur de figure) : la `toile` (panneau / toile d'édition de la marque) dans la colonne de gauche, et la colonne des **sections** à droite — déclarées par l'hôte (prop `sections`, même forme que les onglets : libellé, résumé d'une ligne, section active, `retirerLabel`), repliables, plusieurs ouvertes à la fois, chacune rendant son corps par le slot scopé `section` (`id`). Le squelette est **piloté** : l'état ouvert vit chez l'hôte (`DataChooser.sectionsOuvertes`, source unique de ce qui rend), le clic d'en-tête n'émet que `select`. Deux exclusivités explicites, seules exceptions au multi-ouvert : **Population ↔ Territoire(s)** (ils hébergent chacun un `FiltreEditor` — jamais deux montés) et le **groupe catalogue** (Données/encodages/Couleur partagent un seul catalogue : une seule de ces sections est ouverte à la fois, les autres restent en en-têtes résumés). Le **Type est le premier tiroir** de la colonne (résumé = le Préréglage courant ; le niveau du Nuage y a suivi) et l'en-tête de la modale ne garde que le titre. La colonne des sections est **l'unique zone de défilement du corps** : `FiltreEditor` (section Population) y vit en boîte noire avec sa barre Expression collante, sans second conteneur défilant autour de lui. la toile de gauche est toujours là en mode figure (les quatre marques y dessinent leur brouillon vivant, à taille réelle du Format réduite pour tenir) ; `sansToile` la supprime au seul mode variable (choisir une Cellule sans figure) : les sections prennent alors toute la largeur plutôt qu'une colonne vide ;
- l'en-tête d'une dimension a **une seule implémentation** (`dialogue/EnteteDimension.vue`, variantes `bande` pour la bande héritée et `section` pour le tiroir compact : icône, libellé, résumé à droite, chevron ; la correspondance section → icône vit dans `content.ts`, à côté des libellés) ;
- le mode `colonnes` : le slot `toile` pleine largeur en tête, puis les colonnes `liste` et `detail` — hérité du dialogue Présentation supprimé en #1666, plus aucun dialogue ne l'utilise (candidat au nettoyage du squelette) ; le mode `etat` remplace le corps par le slot `etat` (chargement, erreur) ;
- la bascule téléphone (≤ 760 px) : en mode colonnes, une seule colonne `liste` ↔ `detail` selon `mobileStep` et le lien retour (prop `backLabel`, événement `back`) ; en mode sections, la toile est épinglée en haut (~38 % de la hauteur du corps) et les sections défilent dessous ;
- le pied d'actions (slot `pied`), hors du corps qui défile : sur téléphone il reste fixe, raison de validation comprise, à côté de « Valider ».

La coquille et le vocabulaire `choix-donnees__*` (ligne, liste, bascule, détail, champs, boutons) vivent une seule fois dans `dialogue/dialogueFigure.css`, importé par le squelette ; un dialogue n'a pas de CSS de coquille à recopier. Le palier téléphone est partagé par `dialogue/telephone.ts`.

Les sections « Mise en page » et « Style » de l'Éditeur lisent leur langue unique dans `miseEnPageStyle.ts` (module pur, nommé par ses deux sections pour laisser Axes, #1611, à côté) : clés de lignes, applicabilité Style par marque, état des attributs de Figure et état Style retombé sur les défauts partagés des marques (`barresVides`, `courbeVide`, `FIGURE_BAR_WIDTH_DEFAUT`). Le descripteur d'édition de chaque marque déclare ses sections **ordonnées** (`sections` dans `operations/descripteurMarque.ts`, ADR-0062 décision 4) : l'hôte rend exactement cette liste après le tiroir Type, sans liste en dur ; Axes et Ligne de repère ne sont déclarés que par les marques qui les portent.

## Contenus et libellés

Les libellés et textes d'interface vivent dans `app/src/cahier/content.ts` (ou
les constantes de présentation de la marque), jamais en dur dans un rendu. Les
faits de domaine (valeurs, unités, statuts, dates, identités) viennent des
contrats producteur/API, jamais d'une copie dans l'application.

## Règles à respecter

- Un brouillon de figure ne change que par les **opérations de figure**
  (`operations/index.ts`), jamais par mutation directe de la spec.
- Le dialogue ne commite qu'une fois, au **« Valider »** de l'hôte.
- L'état d'un panneau ne s'applique que tant qu'il est le panneau actif ; l'état
  d'une marque persiste dans son propre brouillon à travers les bascules de
  marque.
- **La Couleur est un encodage sur chaque marque**, résolue par la loi partagée
  `core/couleurComposition.ts` (échelle, catégories, légende) ; chaque marque ne
  fournit que ses cibles.
- Les migrations de format se font **à la lecture**, dans la seule facette
  persistance de la marque.

## Garde-fous

- `app/src/__tests__/cahier-figure-facettes-marque.spec.ts` vérifie que chaque
  marque d'un Préréglage a une facette dans chaque registre (édition,
  composition, persistance, rendu) — voir ce test pour le contrat exact.
- `app/src/__tests__/cahier-figure-panneaux-1556.spec.ts` vérifie le contrat
  hôte ↔ panneau : chaque panneau est monté seul (choisir, confirmer, sélection
  en attente au Valider, éligibilité) et l'hôte ne porte aucun parcours de
  marque.
