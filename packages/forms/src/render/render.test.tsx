import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useState } from 'react'

import type { Field, RecordData, SchemaDocument } from '../types'
import { FormRenderer, errorsByField, visibleFields } from './FormRenderer'
import { formatDate, formatMoney, formatValue, plural } from './format'
import { fieldRegistry } from './registry'
import { FIELD_TYPES } from '../types'

const f = (over: Partial<Field> & Pick<Field, 'id' | 'type'>): Field => ({
  key: over.id,
  label: over.id,
  section_id: 's1',
  span: 6,
  required: false,
  show_in_list: false,
  filterable: false,
  archived: false,
  ...over,
})

const doc = (
  fields: Field[],
  sections = [{ id: 's1', title: 'Основное', sort: 0 }],
): SchemaDocument => ({
  schema_version: 1,
  title_field: fields[0]?.id ?? '',
  sections,
  fields,
})

function Harness({
  d,
  initial = {},
  mode = 'edit' as const,
  ...rest
}: {
  d: SchemaDocument
  initial?: RecordData
  mode?: 'edit' | 'view'
  newFieldIds?: string[]
}) {
  const [v, setV] = useState<RecordData>(initial)
  return (
    <>
      <FormRenderer
        doc={d}
        values={v}
        mode={mode}
        onChange={(id, val) => setV((p) => ({ ...p, [id]: val }))}
        {...rest}
      />
      <output data-testid="out">{JSON.stringify(v)}</output>
    </>
  )
}

const out = () => JSON.parse(screen.getByTestId('out').textContent || '{}') as RecordData

describe('fieldRegistry', () => {
  it('link во view: http(s) — ссылкой, остальное — текстом', () => {
    const d = doc([f({ id: 'l', type: 'link', label: 'Сайт' })])
    const { rerender } = render(
      <FormRenderer doc={d} values={{ l: 'https://ok.example' }} mode="view" />,
    )
    expect(screen.getByRole('link', { name: 'https://ok.example' })).toHaveAttribute(
      'href',
      'https://ok.example',
    )
    rerender(<FormRenderer doc={d} values={{ l: 'javascript:alert(1)' }} mode="view" />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('javascript:alert(1)')).toBeInTheDocument()
  })

  it('покрывает все типы поля из контракта', () => {
    for (const t of FIELD_TYPES) {
      expect(fieldRegistry[t], t).toBeDefined()
      expect(fieldRegistry[t].Edit, t).toBeTypeOf('function')
      expect(fieldRegistry[t].View, t).toBeTypeOf('function')
    }
  })
})

describe('FormRenderer — структура', () => {
  it('секции в порядке sort, пустая секция не рисуется', () => {
    const d = doc(
      [
        f({ id: 'a', type: 'text', section_id: 'b' }),
        f({ id: 'c', type: 'text', section_id: 'a' }),
      ],
      [
        { id: 'a', title: 'Вторая', sort: 2 },
        { id: 'b', title: 'Первая', sort: 1 },
        { id: 'z', title: 'Пустая', sort: 0 },
      ],
    )
    render(<Harness d={d} />)
    const heads = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(heads).toEqual(['Первая', 'Вторая'])
    expect(screen.queryByText('Пустая')).not.toBeInTheDocument()
  })

  it('label связан с контролом, звёздочка только в edit, ошибка вытесняет подсказку', () => {
    const d = doc([
      f({ id: 'a', type: 'text', label: 'Название', required: true, hint: 'Коротко' }),
    ])
    const { rerender } = render(<Harness d={d} />)
    expect(screen.getByLabelText('Название*')).toBeInstanceOf(HTMLInputElement)
    expect(screen.getByText('Коротко')).toBeInTheDocument()

    rerender(
      <FormRenderer
        doc={d}
        values={{}}
        mode="edit"
        errors={[
          {
            field_id: 'a',
            code: 'required',
            message: 'поле «Название» обязательно для заполнения',
          },
        ]}
      />,
    )
    expect(screen.getByText('поле «Название» обязательно для заполнения')).toBeInTheDocument()
    expect(screen.queryByText('Коротко')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Название*')).toHaveAttribute('aria-invalid', 'true')

    rerender(<FormRenderer doc={d} values={{ a: 'x' }} mode="view" />)
    expect(screen.queryByText('Название*')).not.toBeInTheDocument()
    expect(screen.getByText('Название')).toBeInTheDocument()
  })

  it('условное поле появляется и исчезает вживую; скрытое не рендерится вовсе', async () => {
    const user = userEvent.setup()
    const d = doc([
      f({ id: 'over', type: 'checkbox', label: 'Превышение' }),
      f({
        id: 'reason',
        type: 'text',
        label: 'Причина',
        visible_if: { all: [{ field: 'over', op: 'eq', value: true }] },
      }),
    ])
    render(<Harness d={d} />)
    expect(screen.queryByLabelText('Причина')).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /Превышение/ }))
    expect(screen.getByLabelText('Причина')).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: /Превышение/ }))
    expect(screen.queryByLabelText('Причина')).not.toBeInTheDocument()
  })

  it('правило формы подставляет значение при вводе: отметили «Срочно» — приоритет «Высокий»', async () => {
    const user = userEvent.setup()
    const d: SchemaDocument = {
      ...doc([
        f({ id: 'urgent', type: 'checkbox', label: 'Срочно' }),
        f({ id: 'prio', type: 'text', label: 'Приоритет' }),
      ]),
      rules: [
        {
          id: 'r1',
          name: 'Срочное — высокий приоритет',
          when: { all: [{ field: 'urgent', op: 'eq', value: true }] },
          then: { all: [{ field: 'prio', op: 'eq', value: 'Высокий' }] },
          fill: true,
        },
      ],
    }
    render(<Harness d={d} initial={{ prio: 'Обычный' }} />)
    await user.click(screen.getByRole('checkbox', { name: /Срочно/ }))
    expect(out()).toEqual({ urgent: true, prio: 'Высокий' })
    // Правило уже действует — свой выбор пользователь может поставить.
    await user.clear(screen.getByLabelText('Приоритет'))
    await user.type(screen.getByLabelText('Приоритет'), 'Особый')
    expect(out().prio).toBe('Особый')
  })

  it('архивные поля: только со значением, свёрнуто, только чтение', () => {
    const d = doc([
      f({ id: 'a', type: 'text', label: 'Живое' }),
      f({ id: 'old', type: 'text', label: 'Старое', archived: true }),
      f({ id: 'old2', type: 'text', label: 'Пустое старое', archived: true }),
    ])
    render(<Harness d={d} initial={{ old: 'значение' }} />)
    const details = screen.getByText('Архивные поля · 1').closest('details')!
    expect(details).not.toHaveAttribute('open')
    expect(within(details).getByText('значение')).toBeInTheDocument()
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByText('Пустое старое')).not.toBeInTheDocument()
  })

  it('бейдж НОВОЕ у полей, появившихся после версии записи', () => {
    const d = doc([f({ id: 'a', type: 'text', label: 'Период' })])
    render(<Harness d={d} newFieldIds={['a']} />)
    expect(screen.getByText('НОВОЕ')).toBeInTheDocument()
  })

  it('section и note — презентация на всю ширину, без label и контрола', () => {
    const d = doc([
      f({ id: 'h', type: 'section', label: 'Подзаголовок' }),
      f({ id: 'n', type: 'note', label: 'n', hint: 'Пояснение к блоку' }),
      f({ id: 'a', type: 'text', label: 'Поле' }),
    ])
    render(<Harness d={d} />)
    expect(screen.getByText('Подзаголовок')).toBeInTheDocument()
    expect(screen.getByText('Пояснение к блоку')).toBeInTheDocument()
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
  })
})

describe('FormRenderer — контролы пишут значения нужного типа', () => {
  it('number/money: число, пусто → undefined, мусор остаётся текстом', async () => {
    const user = userEvent.setup()
    const d = doc([
      f({ id: 'n', type: 'number', label: 'Число' }),
      f({ id: 'm', type: 'money', label: 'Сумма', config: { currency: 'RUB' } }),
    ])
    render(<Harness d={d} />)
    await user.type(screen.getByLabelText('Число'), '12,5')
    expect(out().n).toBe(12.5)
    await user.type(screen.getByLabelText('Сумма'), '3200000')
    expect(out().m).toBe(3200000)
    expect(screen.getByText('₽')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Число'))
    expect(out()).not.toHaveProperty('n')
    await user.type(screen.getByLabelText('Число'), 'abc')
    expect(out().n).toBe('abc')
  })

  it('checkbox: boolean; select: значение из вариантов; multiselect: массив', async () => {
    const user = userEvent.setup()
    const d = doc([
      f({ id: 'c', type: 'checkbox', label: 'Флаг' }),
      f({
        id: 's',
        type: 'select',
        label: 'Стадия',
        config: { options: [{ value: 'rd', label: 'РД' }] },
      }),
      f({
        id: 'm',
        type: 'multiselect',
        label: 'Разделы',
        config: {
          options: [
            { value: 'ar', label: 'АР' },
            { value: 'kr', label: 'КР' },
          ],
        },
      }),
    ])
    render(<Harness d={d} />)
    await user.click(screen.getByRole('checkbox', { name: /Флаг/ }))
    expect(out().c).toBe(true)
    await user.click(screen.getByLabelText('Стадия'))
    await user.click(screen.getByRole('option', { name: 'РД' }))
    expect(out().s).toBe('rd')
    await user.click(screen.getByLabelText('Разделы'))
    await user.click(screen.getByRole('option', { name: /КР/ }))
    expect(out().m).toEqual(['kr'])
  })

  it('date: ISO; datetime: RFC 3339 с локальной зоной', async () => {
    const user = userEvent.setup()
    const d = doc([
      f({ id: 'd', type: 'date', label: 'Дата' }),
      f({ id: 'dt', type: 'datetime', label: 'Когда' }),
    ])
    render(<Harness d={d} />)
    await user.type(screen.getByLabelText('Дата'), '15032026')
    expect(out().d).toBe('2026-03-15')
    await user.type(screen.getByLabelText('Когда'), '15032026')
    // Дата выбрана → время предзаполнено 00:00; пользователь его правит.
    expect(out().dt).toMatch(/^2026-03-15T00:00:00/)
    await user.clear(screen.getByLabelText('Время'))
    await user.type(screen.getByLabelText('Время'), '1030')
    expect(out().dt).toMatch(/^2026-03-15T10:30:00[+-]\d{2}:\d{2}$/)
  })

  it('user: варианты из ctx.staff, значение — id; view показывает подпись и инициалы', async () => {
    const user = userEvent.setup()
    const d = doc([f({ id: 'u', type: 'user', label: 'Ответственный' })])
    const ctx = { staff: [{ id: 'u1', label: 'Иван Петров', hint: 'ГИП' }] }
    const { rerender } = render(
      <FormRenderer doc={d} values={{}} mode="edit" ctx={ctx} onChange={vi.fn()} />,
    )
    await user.click(screen.getByLabelText('Ответственный'))
    expect(screen.getByRole('option', { name: /Иван Петров/ })).toBeInTheDocument()
    rerender(<FormRenderer doc={d} values={{ u: 'u1' }} mode="view" ctx={ctx} />)
    expect(screen.getByText('Иван Петров')).toBeInTheDocument()
    expect(screen.getByText('ИП')).toBeInTheDocument()
    // Без справочника — id, а не пустота.
    rerender(<FormRenderer doc={d} values={{ u: 'u1' }} mode="view" />)
    expect(screen.getByText('u1')).toBeInTheDocument()
  })

  it('user: фото из HR — в поле просмотра и в списке выбора (правило владельца: аватары из HR)', async () => {
    const user = userEvent.setup()
    const d = doc([f({ id: 'u', type: 'user', label: 'Ответственный' })])
    const ctx = { staff: [{ id: 'u1', label: 'Иван Петров', photo: 'https://s3/u1.jpg' }] }
    const { container, rerender } = render(
      <FormRenderer doc={d} values={{ u: 'u1' }} mode="view" ctx={ctx} />,
    )
    expect(container.querySelector('img')?.getAttribute('src')).toBe('https://s3/u1.jpg')
    rerender(<FormRenderer doc={d} values={{}} mode="edit" ctx={ctx} onChange={vi.fn()} />)
    await user.click(screen.getByLabelText('Ответственный'))
    const opt = screen.getByRole('option', { name: /Иван Петров/ })
    expect(opt.querySelector('img')?.getAttribute('src')).toBe('https://s3/u1.jpg')
  })

  it('table: добавление строки, ввод ячейки, Σ по деньгам, лимит строк, удаление последней → undefined', async () => {
    const user = userEvent.setup()
    const d = doc([
      f({
        id: 't',
        type: 'table',
        label: 'Смета',
        config: {
          max_rows: 2,
          currency: 'RUB',
          columns: [
            { id: 'c1', key: 'name', label: 'Раздел', type: 'text' },
            { id: 'c2', key: 'sum', label: 'Сумма', type: 'money' },
          ],
        },
      }),
    ])
    render(<Harness d={d} />)
    await user.click(screen.getByRole('button', { name: '+ Строка' }))
    await user.click(screen.getByRole('button', { name: '+ Строка' }))
    expect(screen.getByRole('button', { name: '+ Строка' })).toBeDisabled()
    const sums = screen.getAllByRole('textbox', { name: 'Сумма' })
    await user.type(sums[0]!, '3200000')
    // Дробь набирается: «12,» не превращается в 12 на полпути.
    await user.type(sums[1]!, '5400000,5')
    expect(out().t).toEqual([{ c2: 3200000 }, { c2: 5400000.5 }])
    expect((sums[1] as HTMLInputElement).value).toBe('5400000,5')
    await user.clear(sums[1]!)
    await user.type(sums[1]!, '5400000')
    expect(screen.getByText('8 600 000 ₽')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Удалить строку 2' }))
    await user.click(screen.getByRole('button', { name: 'Удалить строку 1' }))
    expect(out()).not.toHaveProperty('t')
  })

  it('file: onUploadFiles получает поле и файлы; view показывает имя из filesById', () => {
    const d = doc([f({ id: 'fl', type: 'file', label: 'Файлы', config: { max_files: 3 } })])
    const onUploadFiles = vi.fn()
    const { container, rerender } = render(
      <FormRenderer doc={d} values={{}} mode="edit" ctx={{ onUploadFiles }} onChange={vi.fn()} />,
    )
    const input = container.querySelector('input[type=file]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'], 'смета.pdf')] } })
    expect(onUploadFiles).toHaveBeenCalledTimes(1)
    expect(onUploadFiles.mock.calls[0]![0].id).toBe('fl')
    rerender(
      <FormRenderer
        doc={d}
        values={{ fl: ['f1'] }}
        mode="view"
        ctx={{
          filesById: {
            f1: {
              id: 'f1',
              record_id: 'r',
              field_id: 'fl',
              name: 'смета.pdf',
              size: 2048,
              mime: '',
              uploaded_by: '',
              uploaded_at: '',
              deleted_at: null,
            },
          },
        }}
      />,
    )
    expect(screen.getByText('смета.pdf')).toBeInTheDocument()
    expect(screen.getByText('PDF')).toBeInTheDocument()
  })
})

describe('helpers', () => {
  it('errorsByField склеивает несколько ошибок поля', () => {
    const m = errorsByField([
      { field_id: 'a', code: 'x', message: 'раз' },
      { field_id: 'a', code: 'y', message: 'два' },
      { code: 'z', message: 'без поля' },
    ])
    expect(m.get('a')).toBe('раз; два')
    expect(m.size).toBe(1)
  })

  it('visibleFields не включает архивные и скрытые', () => {
    const d = doc([
      f({ id: 'a', type: 'text' }),
      f({ id: 'b', type: 'text', archived: true }),
      f({ id: 'c', type: 'text', visible_if: { all: [{ field: 'a', op: 'not_empty' }] } }),
    ])
    expect(visibleFields(d, {}).map((x) => x.id)).toEqual(['a'])
    expect(visibleFields(d, { a: 'x' }).map((x) => x.id)).toEqual(['a', 'c'])
  })

  it('форматирование: деньги ru-RU с валютой, даты дд.мм.гггг, плюрализация', () => {
    const nb = '\u00a0'
    expect(formatMoney(3200000)).toBe(`3${nb}200${nb}000${nb}₽`)
    expect(formatMoney(10.5, 'USD')).toBe(`10,5${nb}$`)
    expect(formatDate('2026-03-15')).toBe('15.03.2026')
    expect(plural(1, 'файл', 'файла', 'файлов')).toBe(`1${nb}файл`)
    expect(plural(3, 'файл', 'файла', 'файлов')).toBe(`3${nb}файла`)
    expect(plural(11, 'файл', 'файла', 'файлов')).toBe(`11${nb}файлов`)
    expect(formatValue(f({ id: 'c', type: 'checkbox' }), true)).toBe('Да')
    expect(formatValue(f({ id: 'c', type: 'checkbox' }), false)).toBe('—')
    expect(formatValue(f({ id: 't', type: 'text' }), '')).toBe('—')
  })
})

describe('поле «Форма» (record_ref)', () => {
  const refs = {
    r: [
      { value: 'p1', label: 'Переделкино_Измалково', hint: 'В работе', href: '/pm/projects/p1' },
      { value: 'p2', label: 'Старый проект', inactive: true },
    ],
  }

  it('в списке только активные записи; выбор кладёт id', async () => {
    const d = doc([f({ id: 'r', type: 'record_ref', label: 'Проект', config: { form_id: 'F' } })])
    render(
      <FormRenderer doc={d} values={{}} mode="edit" ctx={{ recordRefs: refs }} onChange={vi.fn()} />,
    )
    await userEvent.click(screen.getByRole('combobox'))
    expect(screen.getByRole('option', { name: /Переделкино_Измалково/ })).toBeTruthy()
    expect(screen.queryByRole('option', { name: /Старый проект/ })).toBeNull()
  })

  it('просмотр — название ссылкой на запись, закрытая выбранная тоже подписана', () => {
    const d = doc([
      f({ id: 'r', type: 'record_ref', label: 'Проекты', config: { form_id: 'F', multiple: true } }),
    ])
    render(<FormRenderer doc={d} values={{ r: ['p1', 'p2'] }} mode="view" ctx={{ recordRefs: refs }} />)
    const link = screen.getByRole('link', { name: 'Переделкино_Измалково' })
    expect(link.getAttribute('href')).toBe('/pm/projects/p1')
    expect(screen.getByText('Старый проект')).toBeTruthy()
    expect(formatValue(d.fields[0]!, ['p1', 'p2'], { recordRefs: refs })).toBe(
      'Переделкино_Измалково, Старый проект',
    )
  })
})

describe('поле «Контакт» (contact)', () => {
  const d = doc([f({ id: 'c', type: 'contact', label: 'Контакты заказчика' })])
  const ids = ['6f1c2a1e-0d7b-4c55-9a3f-2b8f1e7d9c01', '0b6d4f3a-7e21-4b0c-8d55-1f2e3a4b5c6d']

  it('без компонента хоста: правка просит открыть запись в портале, просмотр — «Контакт»', () => {
    render(<FormRenderer doc={d} values={{}} mode="edit" onChange={vi.fn()} />)
    expect(screen.getByText(/Контакты выбираются в карточке записи/)).toBeTruthy()
    expect(formatValue(d.fields[0]!, ids)).toBe('Контакт, Контакт')
    expect(formatValue(d.fields[0]!, ids, { contactNames: { [ids[0]!]: 'Иванов Иван' } })).toBe(
      'Иванов Иван, Контакт',
    )
  })

  it('компонент хоста получает id и подпись; выбор кладёт список id, пустой — undefined', () => {
    const onChange = vi.fn()
    const Control = vi.fn(({ value, onChange: set, label }: { value: string[]; onChange: (v: string[]) => void; label?: string }) => (
      <button type="button" onClick={() => set(value.length ? [] : ids)}>
        {label}:{value.length}
      </button>
    ))
    render(
      <FormRenderer doc={d} values={{ c: [ids[0]!] }} mode="edit" ctx={{ ContactsControl: Control }} onChange={onChange} />,
    )
    const btn = screen.getByRole('button', { name: 'Контакты заказчика:1' })
    fireEvent.click(btn)
    expect(onChange).toHaveBeenLastCalledWith('c', undefined)
  })
})

describe('цвет секции', () => {
  it('секция с цветом из палитры получает полосу, неизвестный ключ — без цвета', () => {
    const d = doc(
      [f({ id: 'a', type: 'text' }), f({ id: 'b', type: 'text', section_id: 's2' })],
      [
        { id: 's1', title: 'Основное', sort: 0, color: 'blue' },
        { id: 's2', title: 'Прочее', sort: 1, color: 'bogus' as never },
      ],
    )
    render(<FormRenderer doc={d} values={{}} mode="view" />)
    const blue = screen.getByRole('region', { name: 'Основное' })
    expect(blue.getAttribute('data-color')).toBe('blue')
    expect(blue.style.getPropertyValue('--sec-color')).toBe('#0090ff')
    expect(screen.getByRole('region', { name: 'Прочее' }).hasAttribute('data-color')).toBe(false)
  })
})

describe('цвет и иконка варианта «Выбора»', () => {
  const Icon = ({ name }: { name: string }) => <i data-testid="opt-icon">{name}</i>
  const d = doc([
    f({
      id: 'st',
      type: 'select',
      config: {
        options: [
          { value: 'hot', label: 'Горячий', color: 'red', icon: 'lucide:Flame' },
          { value: 'cold', label: 'Холодный' },
        ],
      },
    }),
  ])

  it('в просмотре — чип с иконкой и цветом варианта', () => {
    render(<FormRenderer doc={d} values={{ st: 'hot' }} mode="view" ctx={{ OptionIcon: Icon }} />)
    const chip = screen.getByText('Горячий')
    expect(chip.getAttribute('data-color')).toBe('')
    expect(chip.style.getPropertyValue('--chip-color')).toBe('#e5484d')
    expect(within(chip).getByTestId('opt-icon').textContent).toBe('lucide:Flame')
  })

  it('без цвета и иконки у вариантов — значение текстом, как раньше', () => {
    const plain = doc([
      f({ id: 'st', type: 'select', config: { options: [{ value: 'a', label: 'Альфа' }] } }),
    ])
    render(<FormRenderer doc={plain} values={{ st: 'a' }} mode="view" />)
    expect(screen.getByText('Альфа').hasAttribute('data-color')).toBe(false)
  })
})

describe('список с вариантами из справочника', () => {
  const ctxCat = { catalogs: { stadii: [{ value: 'c1', label: 'Концепция' }, { value: 'c2', label: 'Эскиз' }] } }

  it('варианты и подписи — из справочника, а не свои', () => {
    const d = doc([
      f({ id: 'st', type: 'select', config: { catalog_key: 'stadii', options: [{ value: 'x', label: 'Своё' }] } }),
      f({ id: 'ms', type: 'multiselect', config: { catalog_key: 'stadii' } }),
    ])
    render(<FormRenderer doc={d} values={{ st: 'c1', ms: ['c1', 'c2'] }} mode="view" ctx={ctxCat} />)
    expect(screen.getAllByText('Концепция').length).toBe(2)
    expect(screen.getByText('Эскиз')).toBeTruthy()
    expect(screen.queryByText('Своё')).toBeNull()
  })
})

describe('поле «Контрагент» (counterparty)', () => {
  const cp = f({ id: 'cp', type: 'counterparty', label: 'Контрагент',
    config: { fill: { name: 'n', inn: 'i' } } })
  const d = doc([cp, f({ id: 'n', type: 'text', label: 'Название' }), f({ id: 'i', type: 'text', label: 'ИНН' })])

  it('без справочника контрагентов — название из подписей записи (читатель, 03.12.2026)', () => {
    expect(formatValue(cp, 'id-1', { labels: { 'id-1': 'ООО «Ромашка»' } })).toBe('ООО «Ромашка»')
  })

  it('без компонента хоста — название из counterpartyNames', () => {
    expect(formatValue(cp, 'id-1', { counterpartyNames: { 'id-1': 'ООО «Ромашка»' } })).toBe('ООО «Ромашка»')
    expect(formatValue(cp, 'id-1')).toBe('Контрагент')
  })

  it('выбор в компоненте хоста ставит id и реквизиты в поля fill', () => {
    const onChange = vi.fn()
    const Control = ({ onChange: set }: { onChange: (id?: string, card?: { id: string; name: string; inn: string }) => void }) => (
      <button type="button" onClick={() => set('id-1', { id: 'id-1', name: 'ООО «Ромашка»', inn: '7707083893' })}>выбрать</button>
    )
    render(<FormRenderer doc={d} values={{}} mode="edit" onChange={onChange} ctx={{ CounterpartyControl: Control }} />)
    fireEvent.click(screen.getByText('выбрать'))
    expect(onChange).toHaveBeenCalledWith('cp', 'id-1')
    expect(onChange).toHaveBeenCalledWith('n', 'ООО «Ромашка»')
    expect(onChange).toHaveBeenCalledWith('i', '7707083893')
  })

  it('поля fill только для чтения, пока контрагент выбран', () => {
    render(<FormRenderer doc={d} values={{ cp: 'id-1', n: 'ООО «Ромашка»', i: '7707083893' }} mode="edit" onChange={vi.fn()} />)
    expect((screen.getByDisplayValue('7707083893') as HTMLInputElement).disabled).toBe(true)
  })
})

describe('поле «Контрагент»: пустой реквизит', () => {
  it('поле fill без значения не блокируется — его вписывают руками', () => {
    const cp = f({ id: 'cp', type: 'counterparty', config: { fill: { name: 'n', kpp: 'k' } } })
    const d = doc([cp, f({ id: 'n', type: 'text', label: 'Название' }), f({ id: 'k', type: 'text', label: 'КПП' })])
    render(<FormRenderer doc={d} values={{ cp: 'id-1', n: 'ИП Иванов' }} mode="edit" onChange={vi.fn()} />)
    expect((screen.getByDisplayValue('ИП Иванов') as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByLabelText('КПП') as HTMLInputElement).disabled).toBe(false)
  })
})

describe('поле неизвестного типа (сервер новее библиотеки)', () => {
  it('не роняет форму, показывает пояснение', () => {
    const d = doc([f({ id: 'n', type: 'text', label: 'Название' }), f({ id: 'x', type: 'brand_new' as never, label: 'Новое поле' })])
    render(<FormRenderer doc={d} values={{ x: 'v' }} mode="edit" onChange={vi.fn()} />)
    expect(screen.getByText(/обновите страницу/)).toBeTruthy()
  })
})

describe('поле «Файлы» в форме — размером с поле', () => {
  it('зона загрузки компактная', () => {
    const d = doc([f({ id: 'n', type: 'text', label: 'Название' }), f({ id: 'scan', type: 'file', label: 'Скан' })])
    const { container } = render(<FormRenderer doc={d} values={{}} mode="edit" onChange={vi.fn()} ctx={{ onUploadFiles: vi.fn() }} />)
    expect((container.querySelector('[data-fd-zone]') as HTMLElement).dataset.size).toBe('field')
  })
})

describe('поле «Сотрудник»: кнопка «Я» (29.11.2026)', () => {
  const staff = [
    { id: 's1', label: 'Иванов Иван', me: true },
    { id: 's2', label: 'Петров Пётр' },
  ]
  it('ставит себя одним нажатием и прячется, когда выбран уже я', () => {
    const d = doc([f({ id: 'n', type: 'text', label: 'Название' }), f({ id: 'resp', type: 'user', label: 'Ответственный' })])
    const onChange = vi.fn()
    const { rerender } = render(<FormRenderer doc={d} values={{}} mode="edit" onChange={onChange} ctx={{ staff }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Поставить себя' }))
    expect(onChange).toHaveBeenCalledWith('resp', 's1')
    rerender(<FormRenderer doc={d} values={{ resp: 's1' }} mode="edit" onChange={onChange} ctx={{ staff }} />)
    expect(screen.queryByRole('button', { name: 'Поставить себя' })).toBeNull()
    rerender(<FormRenderer doc={d} values={{ resp: 's2' }} mode="edit" onChange={onChange} ctx={{ staff }} />)
    expect(screen.getByRole('button', { name: 'Поставить себя' })).toBeTruthy()
  })
  it('без отметки «я» в справочнике кнопки нет', () => {
    const d = doc([f({ id: 'n', type: 'text', label: 'Название' }), f({ id: 'resp', type: 'user', label: 'Ответственный' })])
    render(<FormRenderer doc={d} values={{}} mode="edit" onChange={vi.fn()} ctx={{ staff: [{ id: 's2', label: 'Петров' }] }} />)
    expect(screen.queryByRole('button', { name: 'Поставить себя' })).toBeNull()
  })
})
