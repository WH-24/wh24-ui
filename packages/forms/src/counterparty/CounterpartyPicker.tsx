// Поле «Контрагент» (общее для всех модулей, 29.11.2026): поиск по общему
// справочнику; введён ИНН, а в справочнике его нет — «Найти по ИНН» (сервер
// спросит DaData и сохранит найденное); не нашлось или DaData не ответила —
// завести вручную. Реквизиты в текстовые поля формы ставит FormRenderer.
//
// Справочник живёт у хоста (wowhaus-api за прокси модуля) — компонент
// получает только адаптер CounterpartyDirectory.
import { useEffect, useId, useRef, useState, type ComponentType } from 'react'
import { Combobox, Input } from '@wowhaus-24/ui-react'

import type { CounterpartyCard } from '../types.js'
import type { CounterpartyControlProps } from '../render/registry.js'
import styles from './counterparty.module.css'

export type CounterpartyKind = 'company' | 'ip' | 'self_employed' | 'individual'

/** Карточка справочника контрагентов. */
export interface CounterpartyEntry {
  id: string
  kind: CounterpartyKind
  name: string
  inn: string
  kpp: string
  ogrn: string
  legal_address: string
  archived_at: string | null
}

/**
 * Справочник контрагентов хоста. Ошибки `findByINN` с полем `code`:
 * `not_found` — DaData не знает ИНН; `upstream_error` / `not_configured` —
 * DaData недоступна (завести вручную всё равно можно).
 */
export interface CounterpartyDirectory {
  search: (q: string) => Promise<CounterpartyEntry[]>
  get: (id: string) => Promise<CounterpartyEntry>
  findByINN: (inn: string) => Promise<CounterpartyEntry>
  create: (p: { inn: string; name: string; kind: CounterpartyKind }) => Promise<CounterpartyEntry>
  /** Выбрали контрагента (хост помнит названия для списков). */
  onPicked?: (c: CounterpartyEntry) => void
}

const KINDS: Array<{ value: CounterpartyKind; label: string }> = [
  { value: 'company', label: 'Организация' },
  { value: 'ip', label: 'ИП' },
  { value: 'self_employed', label: 'Самозанятый' },
  { value: 'individual', label: 'Физлицо' },
]

const digits = (v: string) => v.replace(/\D/g, '')
const errCode = (e: unknown) => (e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code) : '')

export function counterpartyCard(c: CounterpartyEntry): CounterpartyCard {
  return { id: c.id, name: c.name, inn: c.inn, kpp: c.kpp, ogrn: c.ogrn, legal_address: c.legal_address }
}

export function counterpartyMeta(c: Pick<CounterpartyEntry, 'inn' | 'kpp'>): string {
  return [`ИНН ${c.inn}`, c.kpp ? `КПП ${c.kpp}` : ''].filter(Boolean).join(' · ')
}

export function CounterpartyPicker({
  directory,
  value,
  onChange,
  readOnly,
  id,
  label,
  invalid,
}: CounterpartyControlProps & { directory: CounterpartyDirectory }) {
  const listId = useId()
  const [picked, setPicked] = useState<CounterpartyEntry | null>(null)
  const [q, setQ] = useState('')
  const [options, setOptions] = useState<CounterpartyEntry[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [manual, setManual] = useState<{ inn: string; name: string; kind: CounterpartyKind } | null>(null)
  const seq = useRef(0)

  // Выбранный — карточка по id (и архивный: он остаётся в записи).
  useEffect(() => {
    if (!value) {
      setPicked(null)
      return
    }
    if (picked?.id === value) return
    let alive = true
    directory
      .get(value)
      .then((c) => alive && setPicked(c))
      .catch(() => alive && setPicked(null))
    return () => {
      alive = false
    }
  }, [value, picked?.id, directory])

  // Подсказки — с задержкой 250 мс, последний запрос побеждает.
  useEffect(() => {
    const query = q.trim()
    const my = ++seq.current
    if (!query) {
      setOptions(null)
      return
    }
    const t = setTimeout(() => {
      const d = digits(query)
      directory
        .search(d && d.length === query.replace(/[\s-]/g, '').length ? d : query)
        .then((list) => my === seq.current && setOptions(list))
        .catch(() => my === seq.current && setOptions([]))
    }, 250)
    return () => clearTimeout(t)
  }, [q, directory])

  const choose = (c: CounterpartyEntry) => {
    directory.onPicked?.(c)
    setPicked(c)
    setQ('')
    setOptions(null)
    setManual(null)
    setError('')
    onChange(c.id, counterpartyCard(c))
  }

  const byINN = async (inn: string) => {
    setBusy(true)
    setError('')
    try {
      choose(await directory.findByINN(inn))
    } catch (e) {
      const code = errCode(e)
      if (code === 'not_found' || code === 'upstream_error' || code === 'not_configured') {
        setManual({ inn, name: '', kind: inn.length === 12 ? 'ip' : 'company' })
        if (code !== 'not_found') setError(e instanceof Error ? e.message : 'DaData не ответила')
      } else {
        setError(e instanceof Error ? e.message : 'Не удалось найти по ИНН')
      }
    } finally {
      setBusy(false)
    }
  }

  const createManual = async () => {
    if (!manual?.name.trim()) return
    setBusy(true)
    setError('')
    try {
      choose(await directory.create({ inn: manual.inn, name: manual.name.trim(), kind: manual.kind }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось завести контрагента')
    } finally {
      setBusy(false)
    }
  }

  if (value && picked) {
    return (
      <div className={styles.picked}>
        <div className={styles.pickedText}>
          <div className={styles.name} title={picked.name}>
            {picked.name}
            {picked.archived_at && <span className={styles.archived}> · в архиве</span>}
          </div>
          <div className={styles.meta}>{counterpartyMeta(picked)}</div>
        </div>
        {!readOnly && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Убрать контрагента"
            onClick={() => {
              setPicked(null)
              onChange(undefined)
            }}
          >
            Убрать
          </button>
        )}
      </div>
    )
  }
  if (readOnly) return <div className={styles.meta}>{value ? 'Контрагент' : '—'}</div>

  const inn = digits(q)
  const showByINN = /^(\d{10}|\d{12})$/.test(inn) && options !== null && !options.some((c) => c.inn === inn)
  return (
    <div className={styles.field}>
      <Input
        id={id}
        role="combobox"
        aria-expanded={!!options?.length}
        aria-controls={listId}
        aria-label={label}
        invalid={invalid}
        placeholder="Название или ИНН"
        value={q}
        disabled={busy}
        onChange={(e) => {
          setQ(e.target.value)
          setManual(null)
          setError('')
        }}
      />
      {!!options?.length && (
        <ul id={listId} className={styles.list} role="listbox" aria-label={label ?? 'Контрагенты'}>
          {options.map((c) => (
            <li key={c.id} role="option" aria-selected={false}>
              <button type="button" className={styles.option} onClick={() => choose(c)}>
                <span className={styles.name}>{c.name}</span>
                <span className={styles.meta}>{counterpartyMeta(c)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {showByINN && !manual && (
        <div className={styles.row}>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void byINN(inn)}>
            Найти по ИНН {inn}
          </button>
          {busy && <span className={styles.meta}>Ищем…</span>}
        </div>
      )}
      {manual && (
        <div className={styles.manual}>
          <div className={styles.meta}>По ИНН {manual.inn} ничего не нашлось — заведите контрагента вручную.</div>
          <Input
            aria-label="Название"
            placeholder="Название"
            value={manual.name}
            onChange={(e) => setManual({ ...manual, name: e.target.value })}
          />
          <Combobox
            inputAriaLabel="Тип"
            options={KINDS}
            value={manual.kind}
            onChange={(v) => v && setManual({ ...manual, kind: v as CounterpartyKind })}
          />
          <div className={styles.row}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || !manual.name.trim()}
              onClick={() => void createManual()}
            >
              Завести
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setManual(null)}>
              Отмена
            </button>
          </div>
        </div>
      )}
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
    </div>
  )
}

/** Компонент для RenderContext.CounterpartyControl поверх справочника хоста. */
export function createCounterpartyControl(directory: CounterpartyDirectory): ComponentType<CounterpartyControlProps> {
  function CounterpartyControl(props: CounterpartyControlProps) {
    return <CounterpartyPicker {...props} directory={directory} />
  }
  return CounterpartyControl
}
