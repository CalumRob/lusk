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
  else {
    v = v.split(',')[0]!.trim().replace(/^["']+|["']+$/g, '')
    // Fragment résiduel d'un `var(--font-x)` au milieu d'une pile (« var(--font-x »).
    v = v.replace(/^var\(/i, '').replace(/\)$/, '').trim().replace(/^["']+|["']+$/g, '')
  }
  return v.toLowerCase().replace(/^--?font-/, '').replace(/[\s_-]+/g, ' ').trim()
}

/** Les clés normalisées des polices déclarées, calculées une fois au chargement (#1400 r8). */
const POLICES_AVEC_CLES: readonly { police: PoliceDeclaree; cles: readonly string[] }[] =
  POLICES_DECLAREES.map((p) => ({ police: p, cles: [p.cssValue, p.label, p.token].map(clePolice) }))

function policePourCle(cle: string): PoliceDeclaree | undefined {
  if (!cle) return undefined
  // Égalité, ou préfixe sur un mot entier (« Mozilla Text Variable » → Mozilla Text).
  // Jamais l'inverse : « Mozilla » seul ne désigne aucune police déclarée.
  return POLICES_AVEC_CLES.find(({ cles }) => cles.some((k) => cle === k || cle.startsWith(k + ' ')))?.police
}

/**
 * La police déclarée qu'une valeur ou une pile de polices désigne (#1400 r4),
 * ou `null` : la valeur entière d'abord, puis chaque famille de la pile de
 * gauche à droite — les piles rendues (« Mozilla Text Variable », sans-serif)
 * se rattachent ainsi à leur police déclarée.
 */
export function policeDeclareeDepuisValeur(valeur: string | null | undefined): PoliceDeclaree | null {
  if (!valeur?.trim()) return null
  const directe = policePourCle(clePolice(valeur))
  if (directe) return directe
  for (const segment of valeur.split(',')) {
    const trouvee = policePourCle(clePolice(segment))
    if (trouvee) return trouvee
  }
  return null
}

/**
 * Rattache une valeur de police rencontrée dans un document à l'option déclarée
 * correspondante (#1400 r2) : `var(--font-fira-code)`, « Fira Code » ou
 * `"Fira Code", monospace` donnent la même valeur d'option. Une police hors
 * registre est rendue telle quelle (la boîte l'affiche vide, sans la perdre).
 */
export function valeurPoliceNormalisee(valeur: string | null | undefined): string | null {
  if (!valeur?.trim()) return null
  return policeDeclareeDepuisValeur(valeur)?.cssValue ?? valeur.trim()
}
