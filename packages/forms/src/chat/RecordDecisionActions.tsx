// «Согласовать» и «Отклонить» в шапке полей карточки и окно «Отклонить»
// (причина, возврат на этап). Общие для записи формы, лида и проекта (единые
// карточки, 01.12.2026): откуда решение уходит — решает decision.decide.
import { useState } from 'react'
import { Combobox, Icon, Modal, Textarea } from '@wowhaus-24/ui-react'
import type { RecordDecision } from './recordSlots.js'
import styles from '../pages/pages.module.css'

export function RecordDecisionActions({ decision }: { decision: RecordDecision }) {
  const [deciding, setDeciding] = useState(false)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectReason, setRejectReason] = useState('')
  const [rejectTo, setRejectTo] = useState('')
  const canReject = decision.choices.includes('rejected')
  const decide = (choice: 'approved' | 'rejected', opts?: { body?: string; returnTo?: string }) => {
    setDeciding(true)
    return decision.decide(choice, opts).finally(() => setDeciding(false))
  }
  return (
    <>
      <span className={styles.cardDecide}>
        {canReject && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={deciding}
            onClick={() => {
              setRejectReason('')
              setRejectTo('')
              setRejectOpen(true)
            }}
          >
            <Icon name="close" size={14} /> Отклонить
          </button>
        )}
        <button
          type="button"
          className={['btn', 'btn-sm', styles.approveBtn].join(' ')}
          disabled={deciding}
          onClick={() => void decide('approved').catch(() => undefined)}
        >
          <Icon name="check" size={14} /> {deciding ? 'Сохраняем…' : 'Согласовать'}
        </button>
      </span>
      <Modal
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title="Отклонить"
        description={`Этап «${decision.stepName}»: решение «Против».`}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setRejectOpen(false)}>
              Отмена
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={deciding}
              onClick={() =>
                // Ошибка решения (decide отклонён) — окно остаётся с причиной.
                void decide('rejected', { body: rejectReason, returnTo: rejectTo || undefined }).then(
                  () => setRejectOpen(false),
                  () => undefined,
                )
              }
            >
              Отклонить
            </button>
          </>
        }
      >
        <div className={styles.rejectForm}>
          <label className={styles.rejectRow}>
            <span>Причина</span>
            <Textarea
              aria-label="Причина"
              rows={3}
              value={rejectReason}
              placeholder="Что не так — увидят в ленте записи"
              onChange={(e) => setRejectReason(e.target.value)}
            />
          </label>
          {decision.returnTargets.length > 0 && (
            <div className={styles.rejectRow}>
              <span>Вернуть на этап</span>
              <Combobox
                ariaLabel="Выбрать этап возврата"
                inputAriaLabel="Вернуть на этап"
                placeholder="Не возвращать"
                searchable={false}
                value={rejectTo}
                onChange={setRejectTo}
                options={decision.returnTargets.map((t) => ({ value: t.id, label: t.name }))}
              />
            </div>
          )}
        </div>
      </Modal>
    </>
  )
}
