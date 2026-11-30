import { act, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RecordCard } from './RecordCard'

// 30.11.2026: высота тела карточки считалась один раз — полоса этапов и
// баннеры, пришедшие позже, сдвигали карточку вниз, и низ ленты уезжал за
// край окна. Теперь пересчёт — при любом изменении размеров страницы.
describe('RecordCard: высота тела следит за сдвигом карточки', () => {
  const observers: Array<() => void> = []
  afterEach(() => {
    observers.length = 0
    vi.unstubAllGlobals()
  })

  it('сдвинулась вниз — тело стало ниже', () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          observers.push(cb)
        }
        observe() {}
        disconnect() {}
      },
    )
    Object.defineProperty(window, 'innerWidth', { value: 1400, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })
    let top = 100
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ top, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: top, toJSON() {} }) as DOMRect,
    )
    const { container } = render(
      <RecordCard
        crumbs={[{ label: 'Формы' }]}
        title="Счёт"
        left={{ label: 'Лента', tabs: [{ id: 'f', label: 'Лента' }], render: () => <div>лента</div> }}
        right={{ label: 'Поля', tabs: [{ id: 'p', label: 'Поля' }], render: () => <div>поля</div> }}
      />,
    )
    const body = () => container.querySelector('[style*="height"]') as HTMLElement
    const first = parseInt(body().style.height, 10)
    top = 300
    act(() => observers.forEach((cb) => cb()))
    expect(parseInt(body().style.height, 10)).toBe(first - 200)
    spy.mockRestore()
  })
})
