import { createContext } from 'react'

import type { ApprovalChoice } from '../types.js'

/** Решение по текущему этапу, которое карточка показывает кнопками в шапке полей. */
export interface RecordDecision {
  stepName: string
  /** Какие решения доступны (на «Инициализации» — только «Утверждено»). */
  choices: ApprovalChoice[]
  /** Этапы, на которые «Против» может вернуть запись. */
  returnTargets: Array<{ id: string; name: string }>
  decide: (choice: ApprovalChoice, opts?: { body?: string; returnTo?: string }) => Promise<void>
}

/**
 * Места карточки записи для ленты (30.11.2026, владелец: маршрут — «как в лиде
 * в блоке с полями», «Согласовать» и «Отклонить» вместо «Редактировать»).
 * Карточка (`FormRecordView`) даёт ленте (`RecordChat`) место под маршрут в
 * колонке полей и берёт у неё решение по этапу для кнопок в шапке полей. Нет
 * карточки — лента показывает маршрут у себя, как раньше.
 */
export interface RecordSlots {
  routeEl: HTMLElement | null
  setDecision: (d: RecordDecision | null) => void
}

export const RecordSlotsContext = createContext<RecordSlots | null>(null)
