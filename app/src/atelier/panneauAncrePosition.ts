/**
 * La géométrie d'ancrage des panneaux de la boîte à outils (#1391 retour),
 * pure : à droite du déclencheur, bascule à gauche ou au-dessus quand la
 * place manque, toujours bornée au viewport.
 */

export interface RectAncre { left: number; right: number; top: number; bottom: number }

export function positionPanneau(
  a: RectAncre,
  largeurPanneau: number,
  hauteurPanneau: number,
  viewportLargeur: number,
  viewportHauteur: number,
): { left: number; top: number } {
  const marge = 12
  const ecart = 8
  let left = a.right + ecart
  if (left + largeurPanneau > viewportLargeur - marge) {
    const bascule = a.left - largeurPanneau - ecart
    left = bascule >= marge ? bascule : Math.max(marge, viewportLargeur - marge - largeurPanneau)
  }
  let top = a.top
  if (top + hauteurPanneau > viewportHauteur - marge) {
    top = a.top - hauteurPanneau - ecart
  }
  top = Math.max(marge, Math.min(top, Math.max(marge, viewportHauteur - marge - hauteurPanneau)))
  left = Math.max(marge, Math.min(left, Math.max(marge, viewportLargeur - marge - largeurPanneau)))
  return { left, top }
}
