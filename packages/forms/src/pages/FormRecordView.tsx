/**
 * FormRecordView — экран C в режиме просмотра: шапка (№ · название · статус ·
 * автор и даты · действия), тело через FormRenderer(view), «История» —
 * раскрывающаяся панель с диффом.
 *
 * С лентой (`discussion`) запись открывается в общей карточке записи
 * `RecordCard` из ui-react — той же, что у лида, проекта и ФМ: слева лента,
 * справа поля. Истории отдельной вкладкой там нет: правки записи показывает
 * сама лента (`RecordChat` с `history`), как у лида.
 *
 * Один и тот же компонент для полной страницы и для drawer быстрого
 * просмотра из списка: контейнер решает хост.
 */
import { useMemo, useState, type ReactNode } from "react";
import { Combobox, Icon, Modal, RecordCard, Textarea, type MenuEntry } from "@wowhaus-24/ui-react";

import type {
  Form,
  FormRecord,
  RecordHistoryEntry,
  RecordRoute,
  SchemaDocument,
} from "../types.js";
import {
  myDecisionStep,
  recordStages,
  routeAllowsEdit,
} from "../chat/logic.js";
import { RecordSlotsContext, type RecordDecision, type RecordSlots } from "../chat/recordSlots.js";
import { FormRenderer } from "../render/FormRenderer.js";
import { actorLabel, withSystemValues } from "../render/system.js";
import { formatDateTime, type FormatContext } from "../render/format.js";
import type { RenderContext } from "../render/registry.js";
import { RecordHistory } from "./RecordHistory.js";
import {
  DEFAULT_RECORD_STATUSES,
  StatusPill,
  statusLabel,
  type StatusLabel,
} from "./StatusPill.js";
import { Banner } from "./states.js";
import styles from "./pages.module.css";

export interface FormRecordViewProps {
  form: Form;
  /** Схема ВЕРСИИ записи (record.form_version), не черновик формы. */
  schema: SchemaDocument;
  record: FormRecord;
  ctx?: RenderContext;
  statusLabels?: Record<string, StatusLabel>;
  actorName?: (id: string) => string;
  onBack?: () => void;
  backLabel?: string;
  onEdit?: () => void;
  onDelete?: () => void;
  /** Дополнительные действия справа в шапке. */
  actions?: ReactNode;
  /** Загрузка истории по требованию (кнопка «История»). С лентой не нужна: правки — в ленте. */
  loadHistory?: () => Promise<RecordHistoryEntry[]>;
  /** Запись старше текущей версии формы — подсказать, что при правке попросят новые поля. */
  currentVersion?: number;
  /**
   * Лента записи (RecordChat). Есть — запись открывается в карточке записи
   * `RecordCard` (стандарт лида): шапка, слева лента, справа поля. Своей
   * вёрстки «как у лида» здесь нет (владелец 14.11.2026).
   */
  discussion?: ReactNode;
  /** Ссылка на задачу Pyrus, с которой сверяется запись: «Открыть в Pyrus». */
  pyrusUrl?: string;
  /**
   * Маршрут согласования записи (хост получает его из ленты — `RecordChat`
   * `onRoute`). У формы с «Отображать статусы согласования» карточка записи
   * показывает по нему полосу стадий, как у лида: «Инициализация», дальше
   * названия этапов. Нет маршрута или этапов — полосы нет. По нему же
   * решается, видна ли «Редактировать»: у формы с маршрутом — только пока
   * запись на «Инициализации».
   */
  route?: RecordRoute | null;
}

export function FormRecordView({
  form,
  schema,
  record,
  ctx = {},
  statusLabels = DEFAULT_RECORD_STATUSES,
  actorName,
  onBack,
  backLabel,
  onEdit,
  onDelete,
  actions,
  loadHistory,
  currentVersion,
  discussion,
  pyrusUrl,
  route,
}: FormRecordViewProps) {
  const [history, setHistory] = useState<
    | { kind: "closed" }
    | { kind: "loading" }
    | { kind: "open"; entries: RecordHistoryEntry[] }
    | { kind: "error" }
  >({ kind: "closed" });
  const s = statusLabel(record.status, statusLabels);
  // Место под маршрут в колонке полей и «Согласовать» из ленты (30.11.2026).
  const [routeEl, setRouteEl] = useState<HTMLElement | null>(null);
  const [decision, setDecision] = useState<RecordDecision | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectTo, setRejectTo] = useState("");
  const slots = useMemo<RecordSlots>(
    () => ({ routeEl, setDecision }),
    [routeEl],
  );
  const decide = (
    choice: "approved" | "rejected",
    opts?: { body?: string; returnTo?: string },
  ) => {
    if (!decision) return Promise.resolve();
    setDeciding(true);
    return decision.decide(choice, opts).finally(() => setDeciding(false));
  };
  const who = (id: string | null) => actorLabel(id, actorName);

  const toggleHistory = async () => {
    if (history.kind === "open" || history.kind === "loading") {
      setHistory({ kind: "closed" });
      return;
    }
    if (!loadHistory) return;
    setHistory({ kind: "loading" });
    try {
      setHistory({ kind: "open", entries: await loadHistory() });
    } catch {
      setHistory({ kind: "error" });
    }
  };

  const outdated =
    currentVersion != null && record.form_version < currentVersion;

  const body = (
    <FormRenderer
      doc={schema}
      values={withSystemValues(schema, record.data, {
        record,
        formName: form.name,
        staff: ctx.staff,
      })}
      mode="view"
      ctx={{ ...ctx, lookups: record.lookups }}
    />
  );

  const outdatedBanner = outdated && (
    <Banner>
      Запись сохранена под версией формы v{record.form_version}, текущая — v
      {currentVersion}. При редактировании попросят заполнить новые обязательные
      поля.
    </Banner>
  );

  if (discussion) {
    const menu: MenuEntry[] = onDelete
      ? [{ id: "delete", label: "Удалить", danger: true, onSelect: onDelete }]
      : [];
    // Полоса стадий — только показ: стадию двигает согласование в ленте; без
    // маршрута — статусы записи (как у лида, 17.11.2026).
    const strip = form.route_stages
      ? recordStages(route, record.status, statusLabels)
      : null;
    // Правка — только на «Инициализации»: после отправки на согласование
    // запись задним числом не меняют (владелец 14.11.2026). Сервер проверяет
    // то же; пока маршрут не пришёл из ленты, кнопки нет.
    const editable = routeAllowsEdit(route);
    const canEdit = Boolean(onEdit && editable && form.status === "published");
    // Решение за мной — главная кнопка «Согласовать», «Редактировать» уходит в меню.
    const canApprove = Boolean(decision && myDecisionStep(route ?? null));
    const canReject =
      canApprove && Boolean(decision?.choices.includes("rejected"));
    if (canApprove && canEdit) {
      menu.unshift({
        id: "edit",
        label: "Редактировать",
        onSelect: () => onEdit?.(),
      });
    }
    return (
      <RecordSlotsContext.Provider value={slots}>
        <RecordCard
          crumbs={[
            {
              label: backLabel ?? form.nav_label ?? form.name,
              onClick: onBack,
            },
            { label: "Запись" },
          ]}
          title={record.title || "Без названия"}
          idLabel={`№${record.number}`}
          // Строки «Статус · Создал · Изменено · Версия формы» в шапке нет (владелец
          // 17.11.2026: «удали») — статус показывает полоса стадий.
          pyrusUrl={pyrusUrl}
          stages={strip?.stages}
          stage={strip?.stage}
          headerAside={actions}
          menu={menu}
          notice={outdatedBanner || undefined}
          left={{
            label: "Обсуждение",
            bare: true,
            tabs: [{ id: "feed", label: "Обсуждение" }],
            selfScroll: ["feed"],
            render: () => (
              <div className={styles.cardFeed} data-record-feed="">
                {discussion}
              </div>
            ),
          }}
          right={{
            label: "Поля",
            tabs: [{ id: "fields", label: "Поля" }],
            headAside: () =>
              canApprove ? (
                <span className={styles.cardDecide}>
                  {canReject && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={deciding}
                      onClick={() => {
                        setRejectReason("");
                        setRejectTo("");
                        setRejectOpen(true);
                      }}
                    >
                      <Icon name="close" size={14} /> Отклонить
                    </button>
                  )}
                  <button
                    type="button"
                    className={[
                      "btn",
                      "btn-primary",
                      "btn-sm",
                      styles.cardEdit,
                    ].join(" ")}
                    disabled={deciding}
                    onClick={() => void decide("approved")}
                  >
                    <Icon name="check" size={14} />{" "}
                    {deciding ? "Сохраняем…" : "Согласовать"}
                  </button>
                </span>
              ) : canEdit ? (
                <button
                  type="button"
                  className={[
                    "btn",
                    "btn-primary",
                    "btn-sm",
                    styles.cardEdit,
                  ].join(" ")}
                  onClick={onEdit}
                >
                  <Icon name="edit" size={14} /> Редактировать
                </button>
              ) : null,
            render: () => (
              <div className={styles.cardTab}>
                <div ref={setRouteEl} className={styles.cardRoute} />
                {body}
              </div>
            ),
          }}
        />
        <Modal
          open={rejectOpen}
          onClose={() => setRejectOpen(false)}
          title="Отклонить"
          description={
            decision ? `Этап «${decision.stepName}»: решение «Против».` : undefined
          }
          footer={
            <>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setRejectOpen(false)}
              >
                Отмена
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deciding}
                onClick={() =>
                  void decide("rejected", {
                    body: rejectReason,
                    returnTo: rejectTo || undefined,
                  }).then(() => setRejectOpen(false))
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
            {decision && decision.returnTargets.length > 0 && (
              <div className={styles.rejectRow}>
                <span>Вернуть на этап</span>
                <Combobox
                  ariaLabel="Выбрать этап возврата"
                  inputAriaLabel="Вернуть на этап"
                  placeholder="Не возвращать"
                  searchable={false}
                  value={rejectTo}
                  onChange={setRejectTo}
                  options={decision.returnTargets.map((t) => ({
                    value: t.id,
                    label: t.name,
                  }))}
                />
              </div>
            )}
          </div>
        </Modal>
      </RecordSlotsContext.Provider>
    );
  }

  const fields = (
    <div className={styles.recFields}>
      {history.kind === "loading" && (
        <div className={styles.muted}>Загружаем историю…</div>
      )}
      {history.kind === "error" && (
        <Banner tone="bad">Не удалось загрузить историю.</Banner>
      )}
      {history.kind === "open" && (
        <RecordHistory
          entries={history.entries}
          schema={schema}
          ctx={ctx}
          actorName={actorName}
        />
      )}
      {body}
    </div>
  );

  return (
    <div className={[styles.page, styles.record].join(" ")}>
      {onBack && (
        <div>
          <button
            type="button"
            className={["btn", "btn-ghost", "btn-sm", styles.back].join(" ")}
            onClick={onBack}
          >
            <Icon name="back" size={14} />
            {backLabel ?? form.nav_label ?? form.name}
          </button>
        </div>
      )}
      <div className={styles.recHead}>
        <div className={styles.recNum} aria-label={`Запись № ${record.number}`}>
          №{record.number}
        </div>
        <div className={styles.recTitleWrap}>
          <div className={styles.recTitleRow}>
            <h1 className={styles.recTitle} title={record.title}>
              {record.title || (
                <span className={styles.muted}>Без названия</span>
              )}
            </h1>
            <StatusPill tone={s.tone}>{s.label}</StatusPill>
          </div>
          <div className={styles.recMeta}>
            <span>Создал {who(record.created_by)}</span>
            <span>·</span>
            <span>{formatDateTime(record.created_at)}</span>
            {record.updated_at !== record.created_at && (
              <>
                <span>·</span>
                <span>
                  изменено {formatDateTime(record.updated_at)}
                  {record.updated_by ? `, ${who(record.updated_by)}` : ""}
                </span>
              </>
            )}
            <span>·</span>
            <span>v{record.form_version}</span>
          </div>
        </div>
        <div className={styles.actions}>
          {actions}
          {pyrusUrl && (
            <a
              className="btn btn-ghost btn-sm"
              href={pyrusUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="external" size={14} /> Открыть в Pyrus
            </a>
          )}
          {loadHistory && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-expanded={history.kind === "open"}
              onClick={toggleHistory}
            >
              <Icon name="list" size={14} /> История
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onDelete}
            >
              <Icon name="trash" size={14} /> Удалить
            </button>
          )}
          {onEdit && form.status === "published" && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onEdit}
            >
              <Icon name="edit" size={14} /> Редактировать
            </button>
          )}
        </div>
      </div>

      {outdatedBanner}

      {fields}
    </div>
  );
}
