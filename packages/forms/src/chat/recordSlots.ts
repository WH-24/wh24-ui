import { createContext } from "react";

/**
 * Места карточки записи для ленты (30.11.2026, владелец: маршрут — «как в лиде
 * в блоке с полями», «вместо „Редактировать“ — „Согласовать“»). Карточка
 * (`FormRecordView`) даёт ленте (`RecordChat`) место под маршрут в колонке
 * полей и берёт у неё действие «Согласовать» для кнопки в шапке полей. Нет
 * карточки — лента показывает маршрут у себя, как раньше.
 */
export interface RecordSlots {
  routeEl: HTMLElement | null;
  setApprove: (fn: (() => Promise<void>) | null) => void;
}

export const RecordSlotsContext = createContext<RecordSlots | null>(null);
