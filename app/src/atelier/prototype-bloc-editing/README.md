# PROTOTYPE — édition des Blocs dans une Page (jetable)

Branche `prototype/atelier-bloc-editing`, jamais fusionnée. Aucun PR, aucun test
dédié, aucune lecture réelle : la Page de démonstration vit en mémoire.

Ouvrir `/atelier` normalement ne change rien. Avec un paramètre de requête :

| URL | Variante |
| --- | --- |
| `/atelier?variant=A` | Manipulation directe : poignée, dépôt sur quatre côtés, gouttière entre colonnes |
| `/atelier?variant=B` | Cliquer pour placer : cibles « Avant / Après / Gauche / Droite », insertion, largeurs en préréglages |
| `/atelier?variant=C` | Rédiger / Mise en page : tuiles déplaçables, colonnes par dépôt latéral, insertion par « + » |

Les flèches ← et → changent de variante (sauf dans un champ de saisie) ; la
barre flottante est masquée dans un build de production. `?variant=` survit à
l'écriture du fragment `#c=`.

Le panneau « Modèle » en bas à gauche montre les rangées, colonnes, poids et
Encadrés après chaque geste, et permet de réinitialiser la démo.

Le même état (`app/src/atelier/prototype-bloc-editing/demo.ts`) est partagé par
les trois variantes. Les opérations s'appuient sur `@/cahier/layout` et
`@/cahier/deplacement` ; seules l'insertion d'un Bloc neuf et l'Encadré
« toujours un nouveau cadre » sont des aides propres au prototype.

Montage : `AtelierView.vue` monte `PrototypeVariant` quand `?variant=` est
présent ; sans le paramètre, la page de production est inchangée.
