import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { ApprovalBlock, type ApprovalBlockStep } from './ApprovalBlock'

const steps: ApprovalBlockStep[] = [
  { id: 'a', name: 'Инициализация', state: 'done', approvers: [{ key: 'p1', name: 'Унтила Тарас', choice: 'approved' }] },
  { id: 'b', name: 'Утверждение оплаты', state: 'current', approvers: [{ key: 'd1', name: 'Финансовый отдел', dept: true }] },
  { id: 'c', name: 'Оплата счета', state: 'ahead', approvers: [{ key: 'd2', name: 'Бухгалтерия', dept: true }] },
  { id: 'd', name: 'Архив', state: 'ahead', approvers: [] },
]

describe('ApprovalBlock — «Согласование и наблюдатели» (как у проекта, 30.11.2026)', () => {
  it('свёрнуто — «Сейчас» и «Далее», стрелка раскрывает весь маршрут', () => {
    render(<ApprovalBlock steps={steps} observers={[]} />)
    const block = screen.getByRole('region', { name: 'Согласование и наблюдатели' })
    const col = within(block).getByRole('group', { name: 'Согласующие' })
    expect(within(col).getByText('Сейчас')).toBeTruthy()
    expect(within(col).getByText('Далее')).toBeTruthy()
    expect(within(col).getByText('2. Утверждение оплаты')).toBeTruthy()
    expect(within(col).queryByText('1. Инициализация')).toBeNull()
    expect(within(col).getByRole('img', { name: 'Ждёт решения' })).toBeTruthy()
    fireEvent.click(within(col).getByRole('button', { name: 'Показать весь маршрут' }))
    expect(within(col).getByText('1. Инициализация')).toBeTruthy()
    expect(within(col).getByText('Пройден')).toBeTruthy()
    expect(within(col).getByRole('img', { name: 'Согласовано' })).toBeTruthy()
    expect(within(block).getByRole('group', { name: 'Наблюдатели' }).textContent).toContain('Нет наблюдателей')
  })

  it('наблюдатели, «Маршрутизация» и пустой маршрут', () => {
    const onSettings = vi.fn()
    const { rerender } = render(
      <ApprovalBlock steps={steps} observers={[{ key: 'o1', name: 'Погудина Лариса' }]} onSettings={onSettings} settingsLabel="Настроить" />,
    )
    expect(screen.getByText('Погудина Лариса')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Настроить' }))
    expect(onSettings).toHaveBeenCalled()
    rerender(<ApprovalBlock steps={[]} observers={[]} />)
    expect(screen.getByText('Маршрут не настроен')).toBeTruthy()
    rerender(<ApprovalBlock steps={steps.map((s) => ({ ...s, state: 'done' as const }))} observers={[]} />)
    expect(screen.getByText('Маршрут пройден')).toBeTruthy()
  })
})
