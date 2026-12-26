# Cahiers publiés

Chaque fichier de ce répertoire est un Cahier (ou un Modèle, territoire
ouvert) publié par le propriétaire depuis l'Atelier, sur le serveur de
développement seulement (« Enregistrer dans le dépôt », #1279).

- Le nom du fichier est l'**identité de contenu** du Cahier : SHA-256 de sa
  forme canonique (`src/cahier/publication.ts`). Modifier un fichier sans
  changer son nom casse son identité — le lecteur la vérifie.
- Un fichier ne doit jamais porter de Formule quand c'est un Modèle, et la
  forme de référence n'y a pas sa place : `npm run build` valide chaque
  fichier avant Vite (`cahier-depot-validation.spec.ts`) et refuse le build
  sur le premier invalide.
- Au build, chaque fichier est servi sous `/cahiers/<identité>.json`, avec
  sa copie compressée `.gz`, et le manifeste `/cahiers/index.json` liste les
  identités présentes.

Une version éditée garde l'ancienne joignable : elle s'enregistre sous sa
nouvelle identité, l'ancien fichier reste sur place.
