import type { FigureMark } from '../types'
import type { DescripteurMarque } from './descripteurMarque'
import { descripteurNuage } from '../nuage/descripteur'
import { descripteurBarres } from '../barres/descripteur'
import { descripteurCourbe } from '../courbe/descripteur'
import { descripteurAnneau } from '../anneau/descripteur'

/** Registre des descripteurs de marque, clé = mark (jamais « type de figure »). */
export const REGISTRE_MARQUES: Partial<Record<FigureMark, DescripteurMarque>> = {
  point: descripteurNuage,
  bar: descripteurBarres,
  line: descripteurCourbe,
  arc: descripteurAnneau,
}

/** Le descripteur d'une marque, ou undefined si la marque n'en a pas. */
export function descripteurMarqueOptionnel(mark: FigureMark): DescripteurMarque | undefined {
  return REGISTRE_MARQUES[mark]
}

/** Les descripteurs enregistrés, dans l'ordre du registre : source unique des marques connues. */
export function descripteursMarques(): DescripteurMarque[] {
  return Object.values(REGISTRE_MARQUES).filter((descripteur): descripteur is DescripteurMarque => descripteur !== undefined)
}

/** Le descripteur de repli des marques inconnues (premier enregistré). */
export function descripteurMarqueParDefaut(): DescripteurMarque {
  const premier = descripteursMarques()[0]
  if (!premier) throw new Error('registre des marques vide')
  return premier
}

/** Le descripteur d'une marque ; erreur explicite si la marque n'en a pas. Réservé aux contrôles d'enregistrement/contrat ; la prod utilise descripteurMarqueOptionnel. */
export function descripteurMarque(mark: FigureMark): DescripteurMarque {
  const descripteur = descripteurMarqueOptionnel(mark)
  if (!descripteur) throw new Error(`Aucun descripteur pour la marque « ${mark} ».`)
  return descripteur
}
