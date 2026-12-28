/**
 * Registre dev-only des éditeurs de condition (#1633) : kind → composant.
 * Le registre des conditions (registreConditions.ts) reste Vue-free ; ce module
 * est importé uniquement par le panneau dev-only.
 */
import type { Component } from 'vue'

import type { ConditionKind } from '../types'
import EditeurNiveau from './EditeurNiveau.vue'
import EditeurRang from './EditeurRang.vue'

export const EDITEURS_CONDITION: Partial<Record<ConditionKind, Component>> = {
  niveau: EditeurNiveau,
  rang: EditeurRang,
}
