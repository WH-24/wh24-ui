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

describe('ApprovalBlock — сотрудники отдела-согласующего (30.11.2026)', () => {
  it('под отделом его сотрудники; у решившего — отметка', () => {
    const s: ApprovalBlockStep[] = [
      {
        id: 'b',
        name: 'Утверждение оплаты',
        state: 'done',
        approvers: [
          {
            key: 'd1',
            name: 'Отдел «Финансовый отдел»',
            dept: true,
            choice: 'approved',
            members: [
              { key: 'm1', name: 'Погудина Лариса', photo: 'https://x/p.jpg', choice: 'approved' },
              { key: 'm2', name: 'Губанова Светлана' },
            ],
          },
        ],
      },
      { id: 'c', name: 'Оплата', state: 'current', approvers: [] },
    ]
    render(<ApprovalBlock steps={s} observers={[]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Показать весь маршрут' }))
    const members = screen.getByRole('list', { name: 'Сотрудники: Отдел «Финансовый отдел»' })
    expect(within(members).getByText('Погудина Лариса')).toBeTruthy()
    expect(within(members).getByText('Губанова Светлана')).toBeTruthy()
    expect(within(members).getAllByRole('img', { name: 'Согласовано' })).toHaveLength(1)
  })
})

describe('ApprovalBlock — настройка шестерёнкой (30.11.2026)', () => {
  it('в заголовке «Согласующие» значок, текстовой ссылки внизу нет', () => {
    const onSettings = vi.fn()
    render(<ApprovalBlock steps={steps} observers={[]} onSettings={onSettings} settingsLabel="Настроить" />)
    const head = screen.getByRole('group', { name: 'Согласующие' })
    const gear = within(head).getByRole('button', { name: 'Настроить' })
    expect(gear.textContent).toBe('')
    fireEvent.click(gear)
    expect(onSettings).toHaveBeenCalled()
  })
})

describe('ApprovalBlock — только наблюдатели и «На контроле» (единые карточки, 30.11.2026)', () => {
  it('без маршрута колонки «Согласующие» нет; кнопка «На контроле»', () => {
    const onToggle = vi.fn()
    render(<ApprovalBlock steps={undefined} observers={[]} watch={{ on: false, onToggle }} />)
    expect(screen.queryByRole('group', { name: 'Согласующие' })).toBeNull()
    const region = screen.getByRole('region', { name: 'Наблюдатели' })
    const btn = within(region).getByRole('button', { name: 'На контроле' })
    expect(btn.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(btn)
    expect(onToggle).toHaveBeenCalled()
  })
})
