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

- Une Page est une grille de 6 colonnes. Chaque Bloc est un rectangle
  `(colonne, portée, ligne, portée de lignes)` ; les lignes sont implicites et
  prennent la hauteur de leur contenu. Un nouveau Bloc fait 6 colonnes et prend
  une nouvelle ligne au bas de la Page (ou à la frontière d'insertion choisie).
- **Déplacer** : glisser une tuile en Mise en page ; l'aperçu s'aligne sur les
  cellules et devient rouge quand la place est refusée. Aux flèches, la tuile
  focalisée se déplace d'une colonne ou d'une ligne.
- **Redimensionner** : poignées gauche/droite (portée de colonnes, 1–6) et
  poignée bas (portée de lignes). Maj+flèches fait la même chose au clavier. Un
  libellé vivant annonce « 3 colonnes sur 6 ».
- **Encadrer** : sélectionner un ou plusieurs Blocs (clic, Maj/Ctrl pour
  plusieurs) puis « Encadrer » crée le plus petit cadre qui les couvre. On peut
  aussi dessiner un cadre dans le vide ; ses quatre bords se redimensionnent et
  les Blocs qui entrent ou sortent sont annoncés visuellement. « Retirer le
  cadre » supprime le cadre, jamais ses Blocs.
- **Règles des cadres** : un Bloc est entièrement dans un cadre ou entièrement
  en dehors ; les cadres ne se chevauchent jamais ; un seul niveau. Un cadre
  vide est permis. Un cadre sans libellé : sa bordure est la seule marque.
- **Chevauchements** : un déplacement ne réorganise que les Blocs qu'il
  chevauche, sur leur ligne, en les poussant vers la droite puis vers le bas. Les
  autres lignes ne bougent pas. Sans place, le geste est refusé avec une raison.
  Un Bloc peut quitter son cadre ; le cadre reste alors vide.
- **Rédiger** : le contenu est posé sur la même grille, cadres compris, sans
  libellé ni séparateur de colonnes. Une poignée au survol/focus permet de
  glisser un Bloc ; les `+` entre les lignes insèrent un Texte ou une Figure de
  6 colonnes.
- **Téléphone** : sous 760 px, tout s'empile dans l'ordre de lecture (ligne puis
  colonne) et chaque cadre reste autour de ses Blocs.
- Le panneau **Modèle** affiche `(col, span, ligne, lignes)` de chaque Bloc et
  de chaque cadre après chaque geste.

## Variante D

- **Rédiger** : poignée au survol/focus, glisser avec marqueur sur quatre côtés,
  dépôt latéral = colonne, `+` Texte/Figure. Aucune gouttière ni bouton de
  largeur au repos ; les colonnes ne sont séparées que par l'espace.
- **Mise en page** : bandeau « Mise en page — faites glisser les blocs et les
  cadres » avec **Terminer**, tuiles filaires, `+` d'insertion, gouttière
  visible au survol seulement.
- **Cadre conteneur** (`cadres.ts`) : posé comme un Bloc, pleine largeur ou dans
  une colonne, avec ses propres lignes/colonnes de Blocs, un seul niveau. Pas de
  libellé « Encadré » : la bordure suffit. Le rembourrage intérieur vaut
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
