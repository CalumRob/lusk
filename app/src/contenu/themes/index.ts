/**
 * Kept deliberately, unused (#1507).
 *
 * The v1 theme tabs retired with the API v1 consumers. Their colours and icons
 * are gathered here for later reuse; no screen imports this module today.
 * The CSS tokens remain owned by `app/src/styles/tokens.css`.
 */
import {
  Building2,
  Home,
  Landmark,
  LayoutDashboard,
  Route,
  Trees,
  Users,
} from 'lucide-vue-next'
import type { Component } from 'vue'

import type { Theme } from '@/payload/types'

export interface CouleurOngletTheme {
  /** The theme anchor hex, mirrored from `--theme-<theme>` in tokens.css. */
  readonly ancre: string
  readonly tokens: {
    readonly base: string
    readonly wash: string
    readonly soft: string
    readonly line: string
    readonly strong: string
  }
}

const tokensPour = (theme: Theme) => ({
  base: `var(--theme-${theme})`,
  wash: `var(--theme-${theme}-wash)`,
  soft: `var(--theme-${theme}-soft)`,
  line: `var(--theme-${theme}-line)`,
  strong: `var(--theme-${theme}-strong)`,
})

/** The six theme tab colours, in canonical theme order. */
export const COULEURS_ONGLETS_THEMES: Readonly<Record<Theme, CouleurOngletTheme>> = {
  mobilite: { ancre: '#6BA3B5', tokens: tokensPour('mobilite') },
  demographie: { ancre: '#8E85C4', tokens: tokensPour('demographie') },
  habitat: { ancre: '#C98F6E', tokens: tokensPour('habitat') },
  economie: { ancre: '#D9A441', tokens: tokensPour('economie') },
  milieux: { ancre: '#A99A5E', tokens: tokensPour('milieux') },
  programmes: { ancre: '#C46A8F', tokens: tokensPour('programmes') },
}

/** The former theme tab icons, one lucide icon per canonical theme. */
export const ICONES_ONGLETS_THEMES: Readonly<Record<Theme, Component>> = {
  mobilite: Route,
  demographie: Users,
  habitat: Home,
  economie: Building2,
  milieux: Trees,
  programmes: Landmark,
}

/** The former « Aperçu » first-tab icon, kept with the theme tab icons. */
export const ICONE_ONGLET_APERCU: Component = LayoutDashboard
