export interface PoliceDeclaree {
  id: string
  label: string
  cssValue: string
  token: string
}

/** The fonts the app declares as tokens (single source: tokens.css). */
export const POLICES_DECLAREES: readonly PoliceDeclaree[] = [
  { id: 'mozilla-text', label: 'Mozilla Text', cssValue: 'var(--font-mozilla-text)', token: '--font-mozilla-text' },
  { id: 'fira-code', label: 'Fira Code', cssValue: 'var(--font-fira-code)', token: '--font-fira-code' },
  { id: 'mozilla-headline', label: 'Mozilla Headline', cssValue: 'var(--font-mozilla-headline)', token: '--font-mozilla-headline' },
]

export const POLICE_PAR_DEFAUT = 'var(--font-mozilla-text)'

function clePolice(valeur: string): string {
  let v = valeur.trim()
  const varMatch = v.match(/^var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)$/i)
  if (varMatch) v = varMatch[1]!
  else v = v.split(',')[0]!.trim().replace(/^["']+|["']+$/g, '')
  return v.toLowerCase().replace(/^--?font-/, '').replace(/[\s_-]+/g, ' ').trim()
}

/**
 * Rattache une valeur de police rencontrée dans un document à l'option déclarée
 * correspondante (#1400 r2) : `var(--font-fira-code)`, « Fira Code » ou
 * `"Fira Code", monospace` donnent la même valeur d'option. Une police hors
 * registre est rendue telle quelle (la boîte l'affiche vide, sans la perdre).
 */
export function valeurPoliceNormalisee(valeur: string | null | undefined): string | null {
  if (!valeur?.trim()) return null
  const cle = clePolice(valeur)
  const trouvee = POLICES_DECLAREES.find((p) => clePolice(p.cssValue) === cle || clePolice(p.label) === cle || clePolice(p.token) === cle)
  return trouvee ? trouvee.cssValue : valeur.trim()
}
