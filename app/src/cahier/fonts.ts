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
