/**
 * RecordChat — лента записи формы с панелью комментария, как в Pyrus:
 * «Утверждено» (решение по этапу маршрута), встреча, «На контроле»,
 * ответственный, срок, затраченное время, @, форматирование, смайлики,
 * картинка, файл. Всё, кроме «На контроле», копится в черновике и уходит
 * одним сообщением по «Отправить» (Ctrl/⌘+Enter).
 *
 * Сверху — маршрут записи: этапы, согласующие и их решения; администратор
 * формы правит маршрут здесь же («Настроить»), без отдельной страницы.
 *
 * С `history` лента показывает и правки записи — между сообщениями, по
 * времени, как лента лида; сверху фильтр «Всё · Сообщения · Изменения».
 */
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Icon, RecordTabs } from "@wowhaus-24/ui-react";

import type { FormsApi } from "../api.js";
import { FormsApiError } from "../api.js";
import type {
  FormFile,
  FormRecord,
  OrgOption,
  RecordComment,
  RecordFeed,
  RecordHistoryEntry,
  RecordRoute,
  SchemaDocument,
} from "../types.js";
import {
  formatDate,
  formatDateTime,
  formatSize,
  type FormatContext,
} from "../render/format.js";
import { RecordHistoryEntryView } from "../pages/RecordHistory.js";
import { Composer } from "./Composer.js";
import { RouteBar } from "./RouteBar.js";
import { RecordSlotsContext } from "./recordSlots.js";
import { Markup } from "./markup.js";
import {
  CHOICE_LABEL,
  availableChoices,
  draftToComment,
  myDecisionStep,
  returnTargets,
  formatMinutes,
  mentionsAi,
  staffIndex,
  type Draft,
} from "./logic.js";
import styles from "./chat.module.css";

export interface RecordChatProps {
  api: FormsApi;
  formId: string;
  recordId: string;
  /** Справочник сотрудников: имена, @, ответственный, согласующие. */
  staff: OrgOption[];
  /** Справочник отделов: согласующим этапа может быть отдел. */
  departments?: OrgOption[];
  /** Может писать в ленту (роль «Редактирование» в модуле). */
  canWrite?: boolean;
  /** Может настраивать маршрут формы (роль «Управление»). */
  canManageRoute?: boolean;
  /** Сообщение изменило запись (ответственный, срок) — обновить карточку. */
  onRecordChange?: (record: FormRecord) => void;
  /** Ошибка открытия файла и прочее, что хост показывает тостом. */
  onError?: (message: string) => void;
  /**
   * «@ИИ» в ленте: нет — участника «ИИ» в списке «@» нет. Вопрос от имени
   * автора уходит в «мозг» через `onAsk` (хост знает адрес сервиса), ответ
   * приходит сообщением от ИИ — лента перечитывается, пока оно не появится.
   */
  ai?: {
    onAsk: (q: { commentId: string; text: string }) => void | Promise<void>;
    /** Открыть источник в портале; нет — обычная ссылка. */
    onNavigate?: (url: string) => void;
  };
  /**
   * Маршрут записи загружен или изменился (решение по этапу, настройка):
   * карточка рисует по нему полосу стадий согласования.
   */
  onRoute?: (route: RecordRoute) => void;
  /**
   * Правки записи — в ленте, как у лида: история записи подгружается и
   * встаёт между сообщениями по времени. Нужны схема версии записи (подписи
   * полей), справочники и имена авторов. Нет — в ленте только сообщения.
   */
  history?: {
    schema: SchemaDocument;
    ctx?: FormatContext;
    actorName?: (id: string) => string;
  };
}

type FeedFilter = "all" | "messages" | "changes";
type FeedItem =
  | { kind: "message"; at: string; c: RecordComment }
  | { kind: "change"; at: string; e: RecordHistoryEntry };

type Load =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; feed: RecordFeed };

function errText(e: unknown, fallback: string): string {
  return e instanceof FormsApiError ? e.message : fallback;
}

export function RecordChat({
  api,
  formId,
  recordId,
  staff,
  departments,
  canWrite = true,
  canManageRoute = false,
  onRecordChange,
  onError,
  ai,
  history,
  onRoute,
}: RecordChatProps) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [replyTo, setReplyTo] = useState<RecordComment | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const people = useMemo(
    () => staffIndex(staff, departments),
    [staff, departments],
  );
  const names = useMemo(() => staff.map((s) => s.label), [staff]);

  // Правки записи для ленты. Сбой истории ленту не роняет: сообщения важнее.
  const withHistory = Boolean(history);
  const [changes, setChanges] = useState<RecordHistoryEntry[]>([]);
  const [changesFailed, setChangesFailed] = useState(false);
  const [filter, setFilter] = useState<FeedFilter>("all");

  const reload = useCallback(async () => {
    if (withHistory) {
      // Через then: и отказ запроса, и сбой самого вызова — только плашка об истории.
      Promise.resolve()
        .then(() => api.records.history(formId, recordId))
        .then(
          (rows) => {
            setChanges(Array.isArray(rows) ? rows : []);
            setChangesFailed(false);
          },
          () => setChangesFailed(true),
        );
    }
    try {
      const feed = await api.records.feed(formId, recordId);
      setLoad({ kind: "ready", feed });
    } catch (e) {
      setLoad({
        kind: "error",
        message: errText(e, "Не удалось загрузить ленту"),
      });
    }
  }, [api, formId, recordId, withHistory]);

  useEffect(() => {
    setLoad({ kind: "loading" });
    void reload();
  }, [reload]);

  // Маршрут — хосту (полоса стадий карточки); функция хоста может меняться каждый рендер.
  const onRouteRef = useRef(onRoute);
  onRouteRef.current = onRoute;
  const route = load.kind === "ready" ? load.feed.route : null;
  useEffect(() => {
    if (route) onRouteRef.current?.(route);
  }, [route]);

  // Новое сообщение — прокрутить вниз.
  const count =
    (load.kind === "ready" ? load.feed.comments.length : 0) + changes.length;
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count, filter]);

  // «@ИИ»: после вопроса ждём ответ сообщением от ИИ (перечитываем ленту раз в 2 с, ≈3 минуты).
  const [waitingAi, setWaitingAi] = useState<string | null>(null);
  useEffect(() => {
    if (!waitingAi) return;
    let n = 0;
    let alive = true;
    const t = window.setInterval(() => {
      n += 1;
      api.records
        .feed(formId, recordId)
        .then((feed) => {
          if (!alive) return;
          setLoad({ kind: "ready", feed });
          if (
            feed.comments.some(
              (c) => c.author_kind === "ai" && c.reply_to === waitingAi,
            )
          )
            setWaitingAi(null);
        })
        .catch(() => undefined);
      if (n >= 90) setWaitingAi(null);
    }, 2000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [waitingAi, api, formId, recordId]);

  const send = async (d: Draft) => {
    const body = draftToComment(d);
    if (replyTo) body.reply_to = replyTo.id;
    const res = await api.records.comment(formId, recordId, body);
    setReplyTo(null);
    if (ai && mentionsAi(d.body)) {
      // Вопрос уходит в «мозг» правами автора; сбой вопроса не отменяет отправленное сообщение.
      try {
        await ai.onAsk({
          commentId: res.comment.id,
          text: res.comment.body || d.body,
        });
        setWaitingAi(res.comment.id);
      } catch {
        onError?.("Сообщение отправлено, но ИИ сейчас недоступен");
      }
    }
    setLoad((s) =>
      s.kind === "ready"
        ? {
            kind: "ready",
            feed: {
              ...s.feed,
              comments: [...s.feed.comments, res.comment],
              route: res.route,
            },
          }
        : s,
    );
    // Решение по этапу меняет статус записи (и открывает или закрывает правку).
    if (d.responsible !== undefined || d.due !== undefined || d.approval)
      onRecordChange?.(res.record);
  };

  const toggleWatch = async () => {
    if (load.kind !== "ready") return;
    const next = !load.feed.watching;
    setLoad({ kind: "ready", feed: { ...load.feed, watching: next } });
    try {
      await api.records.watch(formId, recordId, next);
    } catch (e) {
      setLoad({ kind: "ready", feed: { ...load.feed, watching: !next } });
      onError?.(errText(e, "Не удалось изменить пометку «На контроле»"));
    }
  };

  const openFile = async (f: FormFile) => {
    try {
      const { url } = await api.records.fileUrl(formId, recordId, f.id);
      window.open(url, "_blank", "noopener");
    } catch (e) {
      onError?.(errText(e, "Не удалось открыть файл"));
    }
  };

  // «Согласовать» / «Отклонить» в шапке полей карточки (30.11.2026): решение по
  // этапу, где решение за мной, — тем же сообщением ленты, что и из поля ввода.
  const slots = useContext(RecordSlotsContext);
  const feedRoute = load.kind === "ready" ? load.feed.route : null;
  const decisionStep = myDecisionStep(feedRoute);
  const decisionKey =
    decisionStep && feedRoute
      ? `${decisionStep.id}|${feedRoute.steps.length}`
      : "";
  const setDecision = slots?.setDecision;
  useEffect(() => {
    if (!setDecision) return;
    if (!decisionStep || !feedRoute) {
      setDecision(null);
      return;
    }
    setDecision({
      stepName: decisionStep.name,
      choices: availableChoices(decisionStep),
      returnTargets: returnTargets(feedRoute, decisionStep.id).map((t) => ({
        id: t.id,
        name: t.name,
      })),
      decide: async (choice, opts) => {
        try {
          await api.records.comment(formId, recordId, {
            ...(opts?.body?.trim() ? { body: opts.body.trim() } : {}),
            approval: {
              step_id: decisionStep.id,
              choice,
              ...(opts?.returnTo ? { return_to: opts.returnTo } : {}),
            },
          });
          await reload();
        } catch (e) {
          onError?.(errText(e, "Не удалось сохранить решение"));
        }
      },
    });
    return () => setDecision(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- этап и маршрут сверяются ключом
  }, [setDecision, decisionKey, api, formId, recordId, reload, onError]);

  if (load.kind === "loading") {
    return (
      <section
        className={styles.chat}
        aria-label="Лента записи"
        aria-busy="true"
      >
        <div className={styles.muted}>Загружаем ленту…</div>
      </section>
    );
  }
  if (load.kind === "error") {
    return (
      <section className={styles.chat} aria-label="Лента записи">
        <div className={styles.error} role="alert">
          {load.message}{" "}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void reload()}
          >
            Повторить
          </button>
        </div>
      </section>
    );
  }

  const { feed } = load;
  const byId = new Map(feed.comments.map((c) => [c.id, c]));
  const spentTotal = feed.comments.reduce(
    (n, c) => n + (c.actions.spent_minutes ?? 0),
    0,
  );
  // Сообщения и правки записи — одной лентой по времени (при равном — как пришли).
  const items: FeedItem[] = [
    ...feed.comments.map((c): FeedItem => ({
      kind: "message",
      at: c.created_at,
      c,
    })),
    ...(history
      ? changes.map((e): FeedItem => ({ kind: "change", at: e.at, e }))
      : []),
  ]
    .map((it, i) => ({ it, i, t: Date.parse(it.at) || 0 }))
    .sort((a, b) => a.t - b.t || a.i - b.i)
    .map((x) => x.it);
  const shown = items.filter(
    (it) =>
      filter === "all" ||
      (filter === "messages" ? it.kind === "message" : it.kind === "change"),
  );

  const routeBar = (
    <RouteBar
      api={api}
      formId={formId}
      route={feed.route}
      staff={staff}
      departments={departments}
      canManage={canManageRoute}
      onSaved={() => void reload()}
      onError={onError}
      observers={(feed.watchers ?? []).map((uid) => {
        const p = people.authorStaff(uid);
        return {
          key: uid,
          name: p?.label ?? "Сотрудник",
          photo: p?.photo ?? null,
        };
      })}
    />
  );
  return (
    <section className={styles.chat} aria-label="Лента записи">
      {slots?.routeEl ? createPortal(routeBar, slots.routeEl) : routeBar}

      {feed.staff_unavailable && (
        <div className={styles.error} role="status">
          Справочник сотрудников временно недоступен: решения по этапу и
          уведомления об упоминаниях сейчас не работают.
        </div>
      )}

      {history && (
        <div className={styles.feedTabs}>
          <RecordTabs
            ariaLabel="Фильтр ленты"
            idPrefix="record-feed"
            value={filter}
            onChange={(id) => setFilter(id as FeedFilter)}
            tabs={[
              { id: "all", label: "Всё" },
              {
                id: "messages",
                label: "Сообщения",
                count: feed.comments.length,
              },
              { id: "changes", label: "Изменения", count: changes.length },
            ]}
          />
        </div>
      )}

      {history && changesFailed && (
        <div className={styles.error} role="status">
          Изменения записи не загрузились.{" "}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void reload()}
          >
            Повторить
          </button>
        </div>
      )}

      <div
        className={styles.list}
        ref={listRef}
        role="log"
        aria-label="Сообщения"
      >
        {shown.length === 0 && (
          <div className={styles.muted}>
            {filter === "changes" ? "Изменений пока нет" : "Сообщений пока нет"}
          </div>
        )}
        {shown.map((it) =>
          it.kind === "change" ? (
            <RecordHistoryEntryView
              key={`h-${it.e.id}`}
              entry={it.e}
              schema={history!.schema}
              ctx={history!.ctx}
              actorName={history!.actorName ?? people.author}
              compact
            />
          ) : (
            <Message
              key={it.c.id}
              c={it.c}
              author={commentAuthor(it.c, people.author)}
              name={people.name}
              names={ai ? [...names, "ИИ"] : names}
              quoted={it.c.reply_to ? byId.get(it.c.reply_to) : undefined}
              onNavigate={ai?.onNavigate}
              quotedAuthor={(q) => commentAuthor(q, people.author)}
              requesterName={people.author}
              onReply={
                canWrite || decisionStep ? () => setReplyTo(it.c) : undefined
              }
              onOpenFile={openFile}
              fileUrl={(f) =>
                api.records.fileUrl(formId, recordId, f.id).then((r) => r.url)
              }
            />
          ),
        )}
      </div>

      {waitingAi && (
        <div className={styles.aiThinking} role="status">
          ИИ ищет по данным портала…
        </div>
      )}

      {spentTotal > 0 && (
        <div className={styles.total}>
          Затрачено по записи: {formatMinutes(spentTotal)}
        </div>
      )}

      {(canWrite || decisionStep) && (
        <Composer
          decisionOnly={!canWrite}
          route={feed.route}
          fields={feed.fields}
          staff={staff}
          watching={feed.watching}
          onToggleWatch={() => void toggleWatch()}
          replyTo={
            replyTo
              ? { author: people.author(replyTo.author), body: replyTo.body }
              : null
          }
          onCancelReply={() => setReplyTo(null)}
          onSend={send}
          ai={Boolean(ai)}
        />
      )}
    </section>
  );
}

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ActionLine({ children }: { children: ReactNode }) {
  return <div className={styles.action}>{children}</div>;
}

function Message({
  c,
  author,
  name,
  names,
  quoted,
  quotedAuthor,
  requesterName,
  onReply,
  onOpenFile,
  fileUrl,
  onNavigate,
}: {
  c: RecordComment;
  author: string;
  name: (id: string | null | undefined) => string;
  names: string[];
  quoted?: RecordComment;
  quotedAuthor: (q: RecordComment) => string;
  /** Имя спросившего по его учётке (ответ ИИ: «по запросу …»). */
  requesterName: (userId: string) => string;
  onReply?: () => void;
  onOpenFile: (f: FormFile) => void;
  fileUrl: (f: FormFile) => Promise<string>;
  onNavigate?: (url: string) => void;
}) {
  const isAi = c.author_kind === "ai";
  const isPyrus = c.author_kind === "pyrus";
  const pyrusChanges = isPyrus ? (c.meta?.changes ?? []) : [];
  const missingFiles = isPyrus ? (c.meta?.missing_files ?? []) : [];
  const citations = c.meta?.citations ?? [];
  const a = c.actions;
  const images = c.files.filter((f) => f.mime.startsWith("image/"));
  const others = c.files.filter((f) => !f.mime.startsWith("image/"));
  const valueText = (v: unknown, kind: "staff" | "date") =>
    v == null || v === ""
      ? "не задан"
      : kind === "staff"
        ? name(String(v))
        : formatDate(String(v));

  return (
    <article
      className={styles.msg}
      data-ai={isAi || undefined}
      data-pyrus={isPyrus || undefined}
      aria-label={
        isAi
          ? `Ответ ИИ по запросу ${author}`
          : isPyrus
            ? `Сообщение из Pyrus: ${author}`
            : `Сообщение: ${author}`
      }
    >
      <header className={styles.msgHead}>
        {isAi ? (
          <span className={styles.author}>
            <span className={styles.aiLabel}>Ответ ИИ</span>
            <span className={styles.muted}>
              {" "}
              · по запросу{" "}
              {c.requested_by ? requesterName(c.requested_by) : "коллеги"}
            </span>
          </span>
        ) : (
          <span className={styles.author}>
            {author}
            {isPyrus && (
              <span
                className={styles.pyrusLabel}
                title="Сообщение перенесено из задачи Pyrus"
              >
                Pyrus
              </span>
            )}
          </span>
        )}
        <time dateTime={c.created_at} className={styles.time}>
          {formatDateTime(c.created_at)}
        </time>
        {onReply && (
          <button
            type="button"
            className={styles.reply}
            onClick={onReply}
            aria-label={`Ответить: ${author}`}
          >
            Ответить
          </button>
        )}
      </header>

      {a.approval && (
        <div
          className={[styles.decision, styles[`ch_${a.approval.choice}`]].join(
            " ",
          )}
        >
          <Icon
            name={a.approval.choice === "rejected" ? "close" : "check"}
            size={14}
          />
          {a.approval.choice === "revoked"
            ? `Отозвал(а) решение — этап «${a.approval.step_name}»`
            : `${CHOICE_LABEL[a.approval.choice]} — этап «${a.approval.step_name}»` +
              (a.approval.return_to_name
                ? `, возвращено на «${a.approval.return_to_name}»`
                : "")}
          {a.approval.approver && name(a.approval.approver) !== author && (
            <span className={styles.muted}>
              {" "}
              за {name(a.approval.approver)}
            </span>
          )}
        </div>
      )}

      {pyrusChanges.map((label, i) => (
        <div
          key={i}
          className={[
            styles.decision,
            label.startsWith("Отклонено")
              ? styles.ch_rejected
              : styles.ch_approved,
          ].join(" ")}
        >
          <Icon
            name={label.startsWith("Отклонено") ? "close" : "check"}
            size={14}
          />
          {label}
        </div>
      ))}

      {quoted && (
        <blockquote className={styles.quote}>
          <b>{quotedAuthor(quoted)}:</b>{" "}
          {quoted.body.slice(0, 200) || "вложение"}
        </blockquote>
      )}

      {c.body && (
        <div className={styles.body}>
          <Markup
            text={c.body}
            names={names}
            classes={{ code: styles.code, mention: styles.mention }}
          />
        </div>
      )}

      {isAi && citations.length > 0 && (
        <ol className={styles.aiSources} aria-label="Источники">
          {citations.map((x) => (
            <li key={x.n}>
              <a
                href={x.url}
                onClick={(e) => {
                  if (!onNavigate) return;
                  e.preventDefault();
                  onNavigate(x.url);
                }}
              >
                {x.title}
              </a>
            </li>
          ))}
        </ol>
      )}

      {missingFiles.length > 0 && (
        <div className={styles.muted}>
          Файлы есть только в Pyrus: {missingFiles.join(", ")}
        </div>
      )}

      {a.meeting && (
        <div className={styles.meeting}>
          <Icon name="video" size={16} />
          <div>
            <div className={styles.meetingTitle}>
              {a.meeting.title || "Встреча"}
            </div>
            <div className={styles.muted}>
              {formatDateTime(a.meeting.starts_at)} — {clock(a.meeting.ends_at)}
            </div>
            <a href={a.meeting.url} target="_blank" rel="noopener noreferrer">
              Подключиться
            </a>
          </div>
        </div>
      )}

      {a.responsible && (
        <ActionLine>
          <Icon name="send" size={13} /> Ответственный:{" "}
          {valueText(a.responsible.to, "staff")}
        </ActionLine>
      )}
      {a.due && (
        <ActionLine>
          <Icon name="calendar" size={13} /> Срок: {valueText(a.due.to, "date")}
        </ActionLine>
      )}
      {a.spent_minutes ? (
        <ActionLine>
          <Icon name="timer" size={13} /> Затрачено:{" "}
          {formatMinutes(a.spent_minutes)}
        </ActionLine>
      ) : null}

      {images.length > 0 && (
        <div className={styles.images}>
          {images.map((f) => (
            <Thumb
              key={f.id}
              file={f}
              load={fileUrl}
              onOpen={() => onOpenFile(f)}
            />
          ))}
        </div>
      )}
      {others.length > 0 && (
        <ul className={styles.files} aria-label="Вложения">
          {others.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                className={styles.file}
                onClick={() => onOpenFile(f)}
              >
                <Icon name="clip" size={13} /> {f.name}{" "}
                <span className={styles.muted}>{formatSize(f.size)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

/** Миниатюра картинки: ссылка временная, грузится при показе. */
function Thumb({
  file,
  load,
  onOpen,
}: {
  file: FormFile;
  load: (f: FormFile) => Promise<string>;
  onOpen: () => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  // Ссылку берём один раз на файл: функция загрузки приходит новой при
  // каждой перерисовке ленты, и зависимость от неё перезапрашивала бы ссылку.
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    let alive = true;
    loadRef
      .current(file)
      .then((u) => alive && setSrc(u))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [file]);
  return (
    <button
      type="button"
      className={styles.thumb}
      onClick={onOpen}
      aria-label={`Открыть ${file.name}`}
    >
      {src ? (
        <img src={src} alt={file.name} />
      ) : (
        <Icon name="image" size={20} />
      )}
    </button>
  );
}

/** Автор сообщения: копия из Pyrus — имя из Pyrus, иначе — сотрудник по учётке. */
export function commentAuthor(
  c: RecordComment,
  byUser: (userId: string) => string,
): string {
  if (c.author_kind === "pyrus") return c.meta?.author_name?.trim() || "Pyrus";
  return byUser(c.author);
}
