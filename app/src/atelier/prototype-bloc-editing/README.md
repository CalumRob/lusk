# PROTOTYPE — édition des Blocs dans une Page (jetable)

Branche `prototype/atelier-bloc-editing`, jamais fusionnée. Aucun PR, aucun test
dédié, aucune lecture réelle : la Page de démonstration vit en mémoire.

Ouvrir `/atelier` normalement ne change rien. Avec un paramètre de requête :

| URL | Variante |
| --- | --- |
| `/atelier?variant=D` | **Combinaison (par défaut du sélecteur)** : Rédiger avec les gestes rapides de A, Mise en page avec les tuiles et les poignées de cadre de C |
| `/atelier?variant=A` | Manipulation directe (référence du tour 1) |
| `/atelier?variant=B` | Cliquer pour placer (référence du tour 1) |
| `/atelier?variant=C` | Rédiger / Mise en page (référence du tour 1) |

Les flèches ← et → changent de variante (sauf dans un champ de saisie ou sur une
poignée locale) ; la barre flottante est masquée dans un build de production.
`?variant=` survit à l'écriture du fragment `#c=`.

## Variante D

- **Rédiger** : poignée au survol/focus, glisser avec marqueur sur quatre côtés,
  dépôt latéral = colonne, `+` Texte/Figure. Aucune gouttière ni bouton de
  largeur au repos ; les colonnes ne sont séparées que par l'espace.
- **Mise en page** : bandeau « Mise en page — faites glisser les blocs et les
  cadres » avec **Terminer**, tuiles filaires, `+` d'insertion, gouttière
  visible au survol seulement.
- **Encadré conteneur** (`cadres.ts`) : posé comme un Bloc, pleine largeur ou
  dans une colonne, avec ses propres lignes/colonnes de Blocs, un seul niveau.
  En Mise en page, quatre poignées de bord :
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
comparaison.

Montage : `AtelierView.vue` monte `PrototypeVariant` quand `?variant=` est
présent ; sans le paramètre, la page de production est inchangée.
