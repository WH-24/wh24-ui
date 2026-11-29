import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { createCounterpartyControl, type CounterpartyDirectory, type CounterpartyEntry } from './CounterpartyPicker'

afterEach(cleanup)

const cp: CounterpartyEntry = {
  id: 'id-1', kind: 'company', name: 'ООО «Ромашка»', inn: '7707083893', kpp: '770701001', ogrn: '', legal_address: 'г Москва', archived_at: null,
}

function dir(over: Partial<CounterpartyDirectory> = {}): CounterpartyDirectory {
  return {
    search: vi.fn(async () => [cp]),
    get: vi.fn(async () => cp),
    findByINN: vi.fn(async () => cp),
    create: vi.fn(async () => cp),
    ...over,
  }
}

describe('CounterpartyPicker (общий, 29.11.2026)', () => {
  it('подсказки и выбор отдают id и карточку', async () => {
    const Control = createCounterpartyControl(dir())
    const onChange = vi.fn()
    render(<Control label="Контрагент" onChange={onChange} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Контрагент' }), { target: { value: 'ромаш' } })
    fireEvent.click(await screen.findByText('ООО «Ромашка»'))
    expect(onChange).toHaveBeenCalledWith('id-1', expect.objectContaining({ inn: '7707083893', legal_address: 'г Москва' }))
  })

  it('ИНН без совпадения — «Найти по ИНН»; не нашлось — завести вручную', async () => {
    const d = dir({
      search: vi.fn(async () => []),
      findByINN: vi.fn(async () => {
        throw Object.assign(new Error('нет'), { code: 'not_found' })
      }),
      create: vi.fn(async () => ({ ...cp, id: 'id-3', inn: '632106177310', name: 'Сорокина' })),
    })
    const Control = createCounterpartyControl(d)
    const onChange = vi.fn()
    render(<Control label="Контрагент" onChange={onChange} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Контрагент' }), { target: { value: '632106177310' } })
    fireEvent.click(await screen.findByRole('button', { name: /Найти по ИНН/ }))
    fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'Сорокина' } })
    fireEvent.click(screen.getByRole('button', { name: 'Завести' }))
    await waitFor(() => expect(d.create).toHaveBeenCalledWith({ inn: '632106177310', name: 'Сорокина', kind: 'ip' }))
    expect(onChange).toHaveBeenCalledWith('id-3', expect.objectContaining({ name: 'Сорокина' }))
  })

  it('выбранный — карточка с «Убрать»; только чтение — без кнопки', async () => {
    const Control = createCounterpartyControl(dir())
    const onChange = vi.fn()
    const { rerender } = render(<Control label="Контрагент" value="id-1" onChange={onChange} />)
    expect(await screen.findByText('ООО «Ромашка»')).toBeTruthy()
    expect(screen.getByText('ИНН 7707083893 · КПП 770701001')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Убрать контрагента' }))
    expect(onChange).toHaveBeenCalledWith(undefined)
    rerender(<Control label="Контрагент" value="id-1" onChange={onChange} readOnly />)
    expect(screen.queryByRole('button', { name: 'Убрать контрагента' })).toBeNull()
  })
})
