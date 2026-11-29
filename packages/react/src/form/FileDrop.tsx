import { useEffect, useRef, useState, type DragEvent, type CSSProperties } from 'react'

import { Icon } from '../list/Icon.js'
import { ProgressBar } from '../ProgressBar/ProgressBar.js'

import styles from './form.module.css'

export interface FileDropItem {
  /** Идентификатор вложения на стороне сервиса. */
  id: string
  name: string
  /** Размер в байтах. Не задан — строка размера не рисуется. */
  size?: number
  /**
   * Прямая ссылка на файл. Задавать ТОЛЬКО если она уже получена: у вложений
   * форм публичного URL не бывает, presigned-GET живёт минуты — обычно ссылку
   * берут по клику, через `onOpen`, а не держат в списке заранее.
   */
  href?: string
  /**
   * Состояние загрузки. Не задано — обычный прикреплённый файл, как раньше.
   * `uploading` — под строкой бежит полоса (с `progress` — заполняется),
   * `done` — «Загружен», `error` — «Не загрузился» и «Повторить».
   */
  status?: 'uploading' | 'done' | 'error'
  /** Сколько загружено, 0–100. Только для `uploading`; не задано — полоса бежит. */
  progress?: number
  /** Повторить загрузку после ошибки. Без обработчика ссылки «Повторить» нет. */
  onRetry?: () => void
}

/** Подписи состояния загрузки. */
export interface FileDropStatusLabels {
  uploading: string
  done: string
  error: string
  retry: string
}

const STATUS_LABELS: FileDropStatusLabels = {
  uploading: 'Загружается…',
  done: 'Загружен',
  error: 'Не загрузился',
  retry: 'Повторить',
}

export interface FileDropProps {
  /** Уже прикреплённые файлы. */
  files: FileDropItem[]
  /** Пользователь выбрал или перетащил файлы. Без обработчика зона не рисуется. */
  onAdd?: (files: File[]) => void
  /** Открепить файл. Без обработчика крестик не рисуется. */
  onRemove?: (item: FileDropItem) => void
  /** Клик по имени файла, когда ссылки в `href` нет (её нужно ещё получить). */
  onOpen?: (item: FileDropItem) => void
  /** Фильтр диалога выбора файла (атрибут accept). */
  accept?: string
  /** Потолок количества файлов. По достижении зона скрывается. */
  maxFiles?: number
  disabled?: boolean
  id?: string
  className?: string
  style?: CSSProperties
  /** Свои подписи состояния загрузки (по умолчанию — русские). */
  statusLabels?: Partial<FileDropStatusLabels>
  /**
   * Размер зоны: `zone` — большая зона перетаскивания (по умолчанию), `field` —
   * одна строка высотой с поле ввода (поле «Файлы» в формах, 29.11.2026).
   */
  size?: 'zone' | 'field'
}

function formatSize(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} ГБ`
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} МБ`
  if (n >= 1024) return `${Math.round(n / 1024)} КБ`
  return `${n} Б`
}

/**
 * FileDrop — вложения поля типа «файлы»: зона перетаскивания плюс список
 * прикреплённого.
 *
 * Загрузку и получение ссылок компонент НЕ делает: он отдаёт выбранные `File`
 * наверх и показывает то, что ему дали. Так он одинаково работает и в карточке
 * записи (файл уходит в S3 сразу), и в превью редактора схемы (не уходит
 * никуда).
 */
export function FileDrop({
  files,
  onAdd,
  onRemove,
  onOpen,
  accept,
  maxFiles,
  disabled = false,
  id,
  className,
  style,
  statusLabels,
  size = 'zone',
}: FileDropProps) {
  const labels = { ...STATUS_LABELS, ...statusLabels }
  const inputRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  // Открепили файл с клавиатуры — строка исчезла вместе с кнопкой, и фокус
  // упал бы в начало страницы. Переносим его на крестик соседнего файла, а
  // если файлов не осталось — на зону выбора.
  const removedAt = useRef<number | null>(null)
  useEffect(() => {
    const at = removedAt.current
    if (at === null) return
    removedAt.current = null
    const root = rootRef.current
    const active = document.activeElement
    if (!root || (active && active !== document.body)) return
    const buttons = root.querySelectorAll<HTMLElement>('[data-fd-remove]')
    const next = buttons[Math.min(at, buttons.length - 1)] ?? root.querySelector<HTMLElement>('[data-fd-zone]')
    next?.focus()
  }, [files])
  const [over, setOver] = useState(false)
  // Сколько файлов не вошло по лимиту — говорим, а не отбрасываем молча.
  const [skipped, setSkipped] = useState(0)

  const full = maxFiles != null && files.length >= maxFiles
  const canAdd = Boolean(onAdd) && !disabled && !full

  const add = (list: FileList | null) => {
    if (!list || !onAdd) return
    const picked = Array.from(list)
    // Лишнее отрезаем здесь, а не молча отправляем на сервер: там это 400,
    // и пользователь узнает о потолке после ожидания загрузки.
    const room = maxFiles == null ? picked.length : Math.max(0, maxFiles - files.length)
    if (room > 0) onAdd(picked.slice(0, room))
    setSkipped(Math.max(0, picked.length - room))
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setOver(false)
    if (canAdd) add(e.dataTransfer.files)
  }

  return (
    <div ref={rootRef} className={[styles.fd, className].filter(Boolean).join(' ')} style={style}>
      {files.length > 0 && (
        <ul className={styles.fdList}>
          {files.map((f, index) => (
            <li
              key={f.id}
              className={f.status ? `${styles.fdItem} ${styles.fdItemStatus}` : styles.fdItem}
              data-status={f.status}
            >
              {f.href ? (
                <a
                  className={styles.fdName}
                  href={f.href}
                  title={f.name}
                  target="_blank"
                  rel="noreferrer"
                >
                  {f.name}
                </a>
              ) : onOpen ? (
                <a
                  className={styles.fdName}
                  href="#"
                  title={f.name}
                  onClick={(e) => {
                    e.preventDefault()
                    onOpen(f)
                  }}
                >
                  {f.name}
                </a>
              ) : (
                <span className={styles.fdName} title={f.name}>
                  {f.name}
                </span>
              )}
              {f.size != null && <span className={styles.fdSize}>{formatSize(f.size)}</span>}
              {f.status && (
                <span className={styles.fdStatus} role={f.status === 'error' ? 'alert' : 'status'}>
                  {labels[f.status]}
                  {/* Проценты — только глазам: иначе читалка объявляла бы каждое
                      их изменение. Ход загрузки она берёт у полосы. */}
                  {f.status === 'uploading' && f.progress != null && (
                    <span aria-hidden="true"> {Math.round(Math.min(100, Math.max(0, f.progress)))}%</span>
                  )}
                  {f.status === 'error' && f.onRetry && (
                    <>
                      {' · '}
                      <button type="button" className={styles.fdRetry} onClick={f.onRetry}>
                        {labels.retry}
                      </button>
                    </>
                  )}
                </span>
              )}
              {onRemove && !disabled && (
                <button
                  type="button"
                  className={styles.fdRm}
                  aria-label={`Открепить «${f.name}»`}
                  data-fd-remove=""
                  onClick={(e) => {
                    removedAt.current = document.activeElement === e.currentTarget ? index : null
                    onRemove(f)
                  }}
                >
                  <Icon name="close" size={12} />
                </button>
              )}
              {(f.status === 'uploading' || f.status === 'error') && (
                <ProgressBar
                  className={styles.fdBar}
                  size="sm"
                  tone={f.status === 'error' ? 'bad' : 'brand'}
                  value={f.status === 'error' ? 100 : f.progress}
                  ariaLabel={`${labels.uploading} «${f.name}»`}
                  aria-hidden={f.status === 'error' || undefined}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {onAdd && !full && (
        <div
          className={styles.fdZone}
          data-fd-zone=""
          data-size={size}
          data-over={over || undefined}
          data-disabled={disabled || undefined}
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled || undefined}
          onClick={() => canAdd && inputRef.current?.click()}
          onKeyDown={(e) => {
            if (!canAdd) return
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              inputRef.current?.click()
            }
          }}
          onDragEnter={(e) => {
            e.preventDefault()
            if (canAdd) setOver(true)
          }}
          onDragOver={(e) => {
            e.preventDefault()
            if (canAdd) setOver(true)
          }}
          onDragLeave={(e) => {
            e.preventDefault()
            // Переход курсора на подпись внутри зоны — тоже dragleave; без
            // этой проверки подсветка зоны мигала.
            if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
            setOver(false)
          }}
          onDrop={onDrop}
        >
          <span className={styles.fdIcon} aria-hidden>
            <Icon name="upload" size={size === 'field' ? 16 : 18} />
          </span>
          {size === 'field' ? (
            <span className={styles.fdTitle}>
              Прикрепить файлы
              <span className={styles.fdSub}>
                {' '}
                или перетащите сюда{maxFiles != null && ` · не больше ${maxFiles}`}
              </span>
            </span>
          ) : (
            <>
              <span className={styles.fdTitle}>Перетащите файлы сюда</span>
              <span className={styles.fdSub}>
                или <span className={styles.fdLink}>выберите вручную</span>
                {maxFiles != null && ` · не больше ${maxFiles}`}
              </span>
            </>
          )}
          <input
            id={id}
            ref={inputRef}
            type="file"
            multiple={maxFiles !== 1}
            accept={accept}
            disabled={disabled}
            style={{ display: 'none' }}
            onChange={(e) => {
              add(e.target.files)
              // Сброс, иначе повторный выбор того же файла не даст change.
              e.target.value = ''
            }}
          />
        </div>
      )}
      {/* Вне зоны: когда лимит набран, зона исчезает, а сообщение — нет. */}
      {skipped > 0 && (
        <div className={styles.fdSkipped} role="status">
          {skipped === 1 ? 'Один файл не добавлен' : `Не добавлено файлов: ${skipped}`} — можно не больше{' '}
          {maxFiles}.
        </div>
      )}
    </div>
  )
}
