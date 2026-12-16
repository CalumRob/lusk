/**
 * Signalement de développement d'un libellé v2 absent (#1504).
 *
 * La table des libellés v2 est refusée à la publication pour tout identifiant
 * non libellé ; si une découverte en manque malgré tout, l'interface omet le
 * libellé (jamais l'identifiant technique) et le développement est averti.
 */
export function avertirLibelleManquant(contexte: string): void {
  if (import.meta.env.DEV) console.warn(`[libellé v2 manquant] ${contexte}`)
}
