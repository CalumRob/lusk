/**
 * Inset clavier de la boîte à outils mobile de l'Atelier (#1587).
 *
 * La barre `.cahier-editor__mobile-bar` est fixée au bas du viewport de mise en
 * page ; sur iOS le clavier virtuel ne rétrécit pas ce viewport mais seulement
 * `visualViewport`. L'inset est la part de la fenêtre cachée par le clavier :
 * `innerHeight - (visualViewport.height + visualViewport.offsetTop)`, bornée à 0.
 * Quand le navigateur redimensionne déjà le viewport de mise en page (Android),
 * `innerHeight` suit `visualViewport.height` et l'inset vaut 0 : rien ne double.
 */
export interface ViewportVisuel {
  height: number
  offsetTop: number
}

export function insetClavierMobile(
  innerHeight: number,
  viewport: ViewportVisuel | null | undefined,
): number {
  if (!viewport) return 0
  const hauteurFenetre = Number.isFinite(innerHeight) ? innerHeight : 0
  if (!Number.isFinite(viewport.height) || !Number.isFinite(viewport.offsetTop)) return 0
  return Math.max(0, hauteurFenetre - (viewport.height + viewport.offsetTop))
}
