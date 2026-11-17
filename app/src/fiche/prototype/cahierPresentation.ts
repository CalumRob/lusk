import type { Theme } from '@/payload/types'
import type { ContentSection, ContentSource, TextBlock } from '@/fiche/content/themeContent'
import type { TerritoryIdentity } from '@/fiche/content/territoryFacts'

/** Presentation input of the shared Cahier shell, independent of theme facts.
 * Existing typed Mobilité content conforms unchanged. A custom unit body may
 * supply an empty section list without pretending to be Mobilité evidence.
 */
export interface CahierPresentationContent {
  theme: Theme
  label: string
  territory: TerritoryIdentity
  introduction: readonly TextBlock[]
  units: readonly {
    key: string
    label: string
    introduction: readonly TextBlock[]
    rundown?: readonly TextBlock[]
    sections: readonly ContentSection[]
  }[]
  sourceRegister: readonly ContentSource[]
}
