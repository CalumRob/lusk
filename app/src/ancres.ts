/**
 * Le slug d'ancre partagé des registres Méthodes — #source-<slug> (sources.ts)
 * et #indicateur-<clef> (indicateurs.ts) — et des titres d'un Bloc de texte du
 * Cahier (#1271).
 *
 * Une seule implémentation : accents retirés, minuscules, tout le reste réduit
 * à des tirets. Les clés de payload déjà slugifiées traversent sans changement ;
 * un titre accentué (« Économie ») devient une ancre stable (« economie »).
 */
export function slugifierAncre(prefixe: string, valeur: string): string {
  const base = valeur
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${prefixe}-${base || 'section'}`
}
