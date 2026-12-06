import { THEMES_CANONIQUES, type Theme } from '@/payload/types'
import { NOMS_THEMES } from '@/fiche/onglets'
import { COULEUR_CYCLE_PARTAGE } from '@/styles/editorialPageRoles'

export interface EntreeCouleurPreset {
  label: string
  value: string
  source: string
}

export interface GroupeCouleursPreset {
  id: string
  label: string
  couleurs: EntreeCouleurPreset[]
}

function themeAccent(theme: Theme): EntreeCouleurPreset {
  return {
    label: NOMS_THEMES[theme] ?? theme,
    value: `var(--theme-${theme}-line)`,
    source: `tokens.css: --theme-${theme}-line`,
  }
}

export const GROUPES_COULEURS_PREDEFINIES: readonly GroupeCouleursPreset[] = [
  {
    id: 'texte',
    label: 'Texte',
    couleurs: [
      { label: 'Encre', value: 'var(--editorial-ink, var(--ink))', source: 'tokens.css: --editorial-ink' },
      { label: 'Atténué', value: 'var(--editorial-muted, var(--muted))', source: 'tokens.css: --editorial-muted' },
      { label: 'Accent éditorial', value: 'var(--editorial-margin, var(--red))', source: 'tokens.css: --editorial-margin' },
    ],
  },
  {
    id: 'themes',
    label: 'Accents des thèmes',
    couleurs: THEMES_CANONIQUES.map((t) => themeAccent(t)),
  },
  {
    id: 'modes-mobilite',
    label: 'Mobilité (modes)',
    couleurs: [
      { label: 'Transport collectif / marche', value: 'var(--mode-transit)', source: 'tokens.css: --mode-transit' },
      { label: 'Vélo', value: 'var(--mode-bike)', source: 'tokens.css: --mode-bike' },
      { label: 'Voiture', value: 'var(--mode-car)', source: 'tokens.css: --mode-car' },
      { label: 'Cahier mode pied/TC', value: 'var(--cahier-mode-foot)', source: 'editorialPageRoles.ts: --cahier-mode-foot' },
      { label: 'Cahier mode vélo', value: 'var(--cahier-mode-bike)', source: 'editorialPageRoles.ts: --cahier-mode-bike' },
      { label: 'Cahier mode voiture', value: 'var(--cahier-mode-car)', source: 'editorialPageRoles.ts: --cahier-mode-car' },
      { label: 'Cycle partagé', value: COULEUR_CYCLE_PARTAGE, source: 'editorialPageRoles.ts: COULEUR_CYCLE_PARTAGE' },
    ],
  },
  {
    id: 'figure',
    label: 'Palettes de figure',
    couleurs: [
      { label: 'Figure mode pied/TC', value: 'var(--color-figure-mode-foot)', source: 'tokens.css: --color-figure-mode-foot' },
      { label: 'Figure mode vélo', value: 'var(--color-figure-mode-bike)', source: 'tokens.css: --color-figure-mode-bike' },
      { label: 'Figure mode voiture', value: 'var(--color-figure-mode-car)', source: 'tokens.css: --color-figure-mode-car' },
    ],
  },
]

export const COULEURS_PREDEFINIES: readonly EntreeCouleurPreset[] = GROUPES_COULEURS_PREDEFINIES.flatMap((g) => g.couleurs)

/** For tests: required group ids. */
export const IDS_GROUPES_COULEURS_PREDEFINIES = GROUPES_COULEURS_PREDEFINIES.map((g) => g.id)
