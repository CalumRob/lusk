# PROTOTYPE — édition des Blocs dans une Page (jetable)

Branche `prototype/atelier-bloc-editing`, jamais fusionnée. Aucun PR, aucun test
dédié, aucune lecture réelle : la Page de démonstration vit en mémoire.

Ouvrir `/atelier` normalement ne change rien. Avec un paramètre de requête :

| URL | Variante |
| --- | --- |
| `/atelier?variant=E` | **Grille 6 colonnes** (première du sélecteur) : chaque Bloc et chaque cadre est un rectangle indépendant sur une grille de 6 colonnes |
| `/atelier?variant=D` | **Combinaison** : Rédiger avec les gestes rapides de A, Mise en page avec les tuiles et les poignées de cadre de C |
| `/atelier?variant=A` | Manipulation directe (référence du tour 1) |
| `/atelier?variant=B` | Cliquer pour placer (référence du tour 1) |
| `/atelier?variant=C` | Rédiger / Mise en page (référence du tour 1) |

Les flèches ← et → changent de variante (sauf dans un champ de saisie ou sur une
poignée locale) ; la barre flottante est masquée dans un build de production.
`?variant=` survit à l'écriture du fragment `#c=`.

## Variante E — grille de 6 colonnes

Modèle jetable dans `grille.ts` : ni `cahier.ts` ni `layout.ts` ne sont modifiés.

- **Deux modes parents.** **Aperçu** montre la Page finie, sans poignée, `+`,
  guide ni barre d'outils. **Modifier** ouvre deux sous-modes : **Rédiger** et
  **Mise en page**. Les contrôles sont dans la rangée du haut, à côté de
  **Format** : même style segmenté, « Aperçu / Modifier », puis
  « Rédiger / Mise en page » et Annuler / Rétablir en Modifier. Le corps de la
  Page ne porte plus ni pastille de mode ni bandeau « Terminer » ; le sous-mode
  suffit à revenir à Rédiger.
- **Vocabulaire des commandes** : une seule famille d'**onglets d'action**
  (`proto-e-act` : hauteur 24 px, type 10 px, icône 12 px, retrait `0 6px`,
  filet, fond et couleurs uniques) et une seule famille de **poignées**
  (`proto-e-handle` : carré 18 px, même filet, même fond). Les actions d'un Bloc
  forment un groupe (`proto-e-actgroupe`) posé sur son bord supérieur, aligné à
  droite ; l'onglet d'un cadre est posé sur son bord supérieur, aligné à gauche.
  Les deux groupes restent à plus de 44 px l'un de l'autre ; quand les bords
  coïncident, le Bloc est à droite et le cadre à gauche. Les poignées (déplacer,
  redimensionner) ne sont pas des actions : elles gardent leur carré, sans texte.
- **Aperçu** garde le titre de Page et le Sommaire, mais cache le crayon et la
  corbeille du titre, « Ajouter une page » et les flèches de déplacement du
  Sommaire, tous les contrôles de Bloc/cadre, les `+`, les guides et le panneau
  Modèle.
- Une Page est une grille de 6 colonnes. Chaque Bloc et chaque cadre est un
  rectangle `(colonne, portée, ligne, portée de lignes)` ; les lignes sont
  implicites et prennent la hauteur de leur contenu.
- **Ajouter en Mise en page** : toucher/cliquer une cellule vide ouvre Texte,
  Figure, Encadrer ici. Un texte ou une figure remplit la portée libre de la
  cellule jusqu'au prochain Bloc ou au bord ; `Encadrer ici` crée un cadre sur
  cette portée. Glisser dans le vide dessine un rectangle ; au relâchement, le
  même menu propose un Bloc exactement sur ce rectangle ou un cadre. Le `+` de
  la gouttière et le bouton « Ajouter un Bloc » après la dernière ligne utilisent
  les mêmes tokens que les onglets. Au clavier, Tab entre dans la grille, les
  flèches changent de cellule (occupée ou non), Entrée ouvre le menu.
- **Déplacer / redimensionner** : glisser une tuile, ses poignées gauche/droite
  et bas ; l'aperçu s'aligne sur les cellules et devient rouge quand la place
  est refusée. Aux flèches, la tuile focalisée se déplace ; Maj+flèches la
  redimensionne. Un libellé vivant annonce « 3 colonnes sur 6 ».
- **Doigt** : tous les gestes passent par Pointer Events (pas de glisser HTML5).
  Un appui bref sélectionne ; un appui maintenu (~330 ms) commence le
  déplacement, pour laisser le défilement possible. Les poignées ont une cible
  d'au moins 44 px. La grille de 6 colonnes reste pleine largeur au téléphone ;
  les tuiles montrent une icône, leur genre et les deux premiers mots.
- **Sélection** : un tap sélectionne ; « Sélection multiple » dans le bandeau
  ajoute/retire des Blocs (plus de Maj pour la sélection). « Encadrer » crée le
  plus petit cadre couvrant la sélection.
- **Cadres** : fond teinté `--cahier-encadre-fond` et filet
  `--cahier-encadre-bordure` (filet intérieur `inset 0 0 0 1px`, sans bordure de
  mise en page), sans libellé. La poignée carrée du bas droit déplace le cadre
  sans ses Blocs ; les quatre bords le redimensionnent, avec aperçu des Blocs qui
  entrent ou sortent. Cliquer le bord ou la marge intérieure sélectionne le
  cadre.
- **Retirer un cadre** : un onglet texte « Retirer le cadre » avec l'icône de
  cadre, posé sur le bord supérieur du cadre, aligné à gauche. Il apparaît au
  survol, au focus ou à la sélection du cadre, en Mise en page comme en Rédiger,
  et aussi quand un de ses Blocs est survolé. Ce n'est pas une corbeille et il
  n'est pas dans un coin : la corbeille ne supprime que des Blocs. Survoler
  l'onglet épaissit le filet du cadre sans toucher aux Blocs. Suppr/Retour
  arrière fait la même chose quand le cadre est sélectionné. Il retire le cadre,
  jamais ses Blocs, et passe par l'historique. C'est le seul bouton de retrait
  du cadre : le bandeau de Mise en page ne le duplique plus.
- **Marges et gouttières** : un seul écart `--proto-e-gap` (12 px) entre les
  lignes et entre les colonnes de la grille. Un cadre n'a ni bordure de mise en
  page ni marge extérieure ; son filet est un `box-shadow` intérieur. Ses Blocs
  reçoivent `--space-3` sur les quatre côtés via la tuile, et les Blocs voisins
  sont séparés par le même `--proto-e-gap` qu'entre deux Blocs hors cadre. Deux
  cadres qui se suivent ne partagent donc jamais un bord : la gouttière de la
  grille les sépare. Les Blocs intérieurs n'ont ni padding, ni bordure de boîte,
  ni marge de premier/dernier paragraphe ; `min-width: 0` et
  `overflow-wrap: anywhere` font passer le texte à la ligne dans le Bloc, sans
  le découper. Même règle en Aperçu, Rédiger, Mise en page et au téléphone.
- **Règles des cadres** : un Bloc est entièrement dans un cadre ou entièrement
  en dehors ; les cadres ne se chevauchent jamais ; un seul niveau ; un cadre
  vide est permis. Un cadre sans libellé : son fond et son filet sont la seule
  marque.
- **Chevauchements** : un déplacement ne réorganise que les Blocs qu'il
  chevauche, sur leur ligne, en les poussant vers la droite puis vers le bas. Les
  autres lignes ne bougent pas. Sans place, le geste est refusé avec une raison.
  Un Bloc peut quitter son cadre ; le cadre reste alors vide.
- **Actions d'un Bloc** : un seul groupe d'onglets sur le bord supérieur du
  Bloc, aligné à droite : « Encadrer » (icône de cadre) et « Supprimer »
  (corbeille). « Encadrer » crée un cadre exactement sur le rectangle du Bloc,
  en Rédiger comme en Mise en page, et passe par l'historique ; il est désactivé
  si le Bloc est déjà dans un cadre. « Supprimer » retire le Bloc. Le groupe
  apparaît au survol, au focus ou quand le Bloc est actif. Survoler le groupe met
  le contenu du Bloc en retrait et l'entoure de rouge, sans toucher aux onglets ;
  le Bloc garde sa place. En Mise en page, Suppr/Retour arrière supprime les
  Blocs sélectionnés, jamais pendant qu'un champ de texte est actif. Un Bloc
  supprimé dans un cadre laisse le cadre. Quand c'est le cadre qui est
  sélectionné, Suppr/Retour arrière supprime le cadre seul. L'onglet du cadre et
  le groupe du Bloc restent à plus de 44 px l'un de l'autre.
- **Historique** : une pile de copies de Page pour chaque changement (déplacer,
  redimensionner, ajouter, supprimer, encadrer, retirer un cadre, déplacer ou
  redimensionner un cadre, une édition de texte par enregistrement). Annuler /
  Rétablir sont dans la rangée de contrôles du haut, à côté des modes, en
  Modifier seulement ; Ctrl/Cmd+Z, Ctrl/Cmd+Maj+Z et Ctrl+Y, sauf dans un champ
  de saisie ou un contenteditable.
- **Rédiger** : contenu sur la même grille, cadres compris, sans guide ni
  séparateur vertical. Le `+` vit dans la gouttière de 12 px : invisible au repos,
  il apparaît au survol ou au focus, à gauche de la gouttière, et ne recouvre ni
  un Bloc ni un bord de cadre. Il insère un Texte ou une Figure de 6 colonnes.
  Le texte s'édite directement : un clic dans un Bloc Texte, ou Entrée sur le
  Bloc focalisé, ouvre la zone de saisie (le crayon n'est plus une action à
  part). Le groupe d'onglets et sa poignée sont des overlays absolus qui
  n'ajoutent aucun espace.
- **Téléphone** : Rédiger s'empile dans l'ordre de lecture (ligne puis colonne),
  chaque cadre reste autour de ses Blocs. Un premier appui sur un Bloc révèle son
  groupe d'onglets et sa poignée, en overlay ; un second appui ouvre l'édition du
  texte. Aperçu s'empile sans aucune action. Dans la grille miniature de Mise en
  page, les onglets gardent la même hauteur et le même filet mais perdent leur
  libellé (icône seule, avec `title`/`aria-label`) pour tenir dans les cellules.
  Le retrait de cadre se fait dans la grille (Rédiger ou Mise en page), pas dans
  la pile de lecture.
- **Identité Aperçu / Rédiger** : Aperçu est la Page finie. Rédiger pose
  exactement les mêmes cadres, les mêmes retraits, les mêmes gouttières et les
  mêmes Blocs (positions, largeurs, retours à la ligne) ; seul le chrome
  d'édition en overlay s'ajoute. **Mise en page** ajoute ses guides et ses
  poignées, mais ne change ni les retraits des cadres ni les gouttières. Preuve
  des tours 6 et 7 : même Page capturée en Aperçu et en Rédiger à 1440 et 390 px,
  avec `getBoundingClientRect` de chaque Bloc et de chaque cadre comparé (0
  écart), plus un contrôle temporaire de bascule de mode (Rédiger → Aperçu →
  Rédiger) qui a été exécuté, rapporté puis supprimé. Le tour 7 a aussi mesuré la
  distance entre l'onglet de cadre et chaque groupe d'onglets de Bloc (mini
  45,3 px, donc > 44 px) et l'absence de recouvrement du `+` avec un Bloc, un
  cadre ou un groupe.
- Le panneau **Modèle** affiche `(col, span, ligne, lignes)` de chaque Bloc et
  de chaque cadre après chaque geste ; il est masqué en Aperçu.

## Variante D

- **Rédiger** : poignée au survol/focus, glisser avec marqueur sur quatre côtés,
  dépôt latéral = colonne, `+` Texte/Figure. Aucune gouttière ni bouton de
  largeur au repos ; les colonnes ne sont séparées que par l'espace.
- **Mise en page** : bandeau « Mise en page — faites glisser les blocs et les
  cadres » avec **Terminer**, tuiles filaires, `+` d'insertion, gouttière
  visible au survol seulement.
- **Cadre conteneur** (`cadres.ts`) : posé comme un Bloc, pleine largeur ou dans
  une colonne, avec ses propres lignes/colonnes de Blocs, un seul niveau. Pas de
  libellé « Encadré » : le fond `--cahier-encadre-fond` et le filet
  `--cahier-encadre-bordure` suffisent. Le rembourrage intérieur vaut
  `--space-3`, identique en haut, en bas et sur les côtés. En Mise en page,
  quatre poignées de bord :
  - haut/bas : glisser vers l'extérieur prend le Bloc voisin, vers l'intérieur
    libère la ligne de bord ;
  - gauche/droite : glisser vers l'extérieur répand le cadre sur la colonne
    voisine, vers l'intérieur libère la colonne de bord ;
  - clavier : la poignée est un bouton ; les flèches de son axe agrandissent
    (extérieur) ou réduisent (intérieur) ;
  - seules les poignées qui ont une action sont rendues.
- Le panneau **Modèle** en bas à gauche montre les lignes, colonnes, poids,
  Blocs et cadres conteneurs après chaque geste.

Le même état D (`app/src/atelier/prototype-bloc-editing/cadres.ts`) est partagé
par les remontages de la variante. A, B et C gardent leur modèle du tour 1 pour
comparaison ; E a le sien (`grille.ts`).

Montage : `AtelierView.vue` monte `PrototypeVariant` quand `?variant=` est
présent ; sans le paramètre, la page de production est inchangée.
