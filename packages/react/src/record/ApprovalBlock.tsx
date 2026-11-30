// Блок «Согласование и наблюдатели» внизу/вверху «Полей» карточки записи
// (общий для проектов, лидов и записей форм — владелец 30.11.2026: «вот так
// должен выглядеть блок согласующие везде»; образец — карточка проекта, по
// мотивам Pyrus). Слева согласующие: свёрнуто — этап «Сейчас» и следующий
// «Далее», стрелка раскрывает весь маршрут. Справа наблюдатели. Данные готовит
// хост — блок только показывает.
import { Fragment, useState, type ReactNode } from "react";

import { Avatar } from "../Avatar/Avatar.js";
import { Icon } from "../list/Icon.js";
import styles from "./approvalBlock.module.css";

export type ApprovalStepState =
  "done" | "current" | "ahead" | "skipped" | "rejected";
/** Решение согласующего: пусто — ещё не решал. */
export type ApprovalBlockChoice =
  "" | "approved" | "acknowledged" | "rejected" | "revoked";

export interface ApprovalBlockApprover {
  key: string;
  name: string;
  /** Отдел, а не человек — значок вместо фото. */
  dept?: boolean;
  photo?: string | null;
  choice?: ApprovalBlockChoice;
  /**
   * Отдел: его сотрудники — кто может решить за отдел (достаточно одного). У
   * решившего — его решение (30.11.2026, фото — из кадров).
   */
  members?: Array<{
    key: string;
    name: string;
    photo?: string | null;
    choice?: ApprovalBlockChoice;
  }>;
}

export interface ApprovalBlockStep {
  id: string;
  name: string;
  state: ApprovalStepState;
  approvers: ApprovalBlockApprover[];
  /** Срок этапа («срок до 05.12» / «Просрочено») — только у текущего. */
  due?: ReactNode;
}

export interface ApprovalBlockObserver {
  key: string;
  name: string;
  photo?: string | null;
  /** Ознакомлен(а) — 👍, как в Pyrus. */
  ack?: boolean;
}

export interface ApprovalBlockProps {
  /**
   * Этапы маршрута; null — грузится; undefined — маршрута нет (выключен у
   * формы): колонки «Согласующие» нет, блок — «Наблюдатели».
   */
  steps?: ApprovalBlockStep[] | null;
  observers: ApprovalBlockObserver[];
  /** Маршрут не загрузился — текст вместо этапов. */
  error?: string;
  /** Ссылка внизу блока: «Маршрутизация» у проекта, «Настроить» у формы. */
  onSettings?: () => void;
  settingsLabel?: string;
  className?: string;
  /** «На контроле» — кнопка в заголовке колонки «Наблюдатели». */
  watch?: { on: boolean; busy?: boolean; onToggle: () => void };
}

const BADGE: Record<ApprovalStepState, { label: string; tone: string }> = {
  done: { label: "Пройден", tone: "good" },
  current: { label: "Сейчас", tone: "warn" },
  ahead: { label: "Далее", tone: "muted" },
  skipped: { label: "Пропущен", tone: "muted" },
  rejected: { label: "Отклонён", tone: "bad" },
};

const MARK: Record<string, { sign: string; label: string; tone: string }> = {
  approved: { sign: "✓", label: "Согласовано", tone: "good" },
  acknowledged: { sign: "✓", label: "Ознакомлен(а)", tone: "good" },
  rejected: { sign: "✕", label: "Против", tone: "bad" },
  revoked: { sign: "↺", label: "Решение отозвано", tone: "muted" },
  waiting: { sign: "?", label: "Ждёт решения", tone: "warn" },
};

/** Свёрнуто видны текущий этап и следующий, где кто-то решает. */
function collapsed(steps: ApprovalBlockStep[]): number[] {
  const cur = steps.findIndex(
    (s) => s.state === "current" || s.state === "rejected",
  );
  if (cur < 0) return [];
  const ahead = steps
    .map((_, i) => i)
    .filter((i) => i > cur && steps[i]!.state === "ahead");
  const next = ahead.find((i) => steps[i]!.approvers.length > 0) ?? ahead[0];
  return next === undefined ? [cur] : [cur, next];
}

function Mark({ choice }: { choice: string }) {
  const m = MARK[choice] ?? MARK.waiting!;
  return (
    <span
      className={[styles.mark, styles[`tone_${m.tone}`]].join(" ")}
      role="img"
      aria-label={m.label}
      title={m.label}
    >
      {m.sign}
    </span>
  );
}

export function ApprovalBlock({
  steps,
  observers,
  error,
  onSettings,
  settingsLabel = "Маршрутизация",
  className,
  watch,
}: ApprovalBlockProps) {
  const noRoute = steps === undefined;
  const [all, setAll] = useState(false);
  let body: ReactNode;
  let canToggle = false;
  if (error) body = <span className={styles.empty}>{error}</span>;
  else if (steps === null || steps === undefined)
    body = <span className={styles.empty}>Загрузка…</span>;
  else if (steps.length === 0)
    body = <span className={styles.empty}>Маршрут не настроен</span>;
  else {
    const short = collapsed(steps);
    canToggle = short.length < steps.length;
    const shown = all ? steps.map((_, i) => i) : short;
    body =
      shown.length === 0 ? (
        <span className={styles.empty}>Маршрут пройден</span>
      ) : (
        <ul className={styles.list}>
          {shown.map((i) => {
            const st = steps[i]!;
            const badge = BADGE[st.state];
            return (
              <li key={st.id} className={styles.stage}>
                <span className={styles.stageHead}>
                  <span
                    className={[
                      styles.badge,
                      styles[`tone_${badge.tone}`],
                    ].join(" ")}
                  >
                    {badge.label}
                  </span>
                  <span>
                    {i + 1}. {st.name}
                  </span>
                  {st.state === "current" && st.due}
                </span>
                {st.approvers.map((a) => (
                  <Fragment key={a.key}>
                    <span className={styles.row}>
                      {/* Решения ждут только на текущем этапе; впереди — без значка. */}
                      {a.choice ? (
                        <Mark choice={a.choice} />
                      ) : st.state === "current" ? (
                        <Mark choice="waiting" />
                      ) : (
                        <span className={styles.markGap} aria-hidden="true" />
                      )}
                      {a.dept ? (
                        <span className={styles.ava} aria-hidden="true">
                          <Icon name="users" size={11} />
                        </span>
                      ) : (
                        <Avatar
                          name={a.name}
                          src={a.photo ?? undefined}
                          size={18}
                          square
                          className={styles.ava}
                        />
                      )}
                      <span className={styles.name}>{a.name}</span>
                    </span>
                    {a.dept && a.members && a.members.length > 0 && (
                      <ul
                        className={styles.members}
                        aria-label={`Сотрудники: ${a.name}`}
                      >
                        {a.members.map((m) => (
                          <li key={m.key} className={styles.row}>
                            {m.choice ? (
                              <Mark choice={m.choice} />
                            ) : (
                              <span
                                className={styles.markGap}
                                aria-hidden="true"
                              />
                            )}
                            <Avatar
                              name={m.name}
                              src={m.photo ?? undefined}
                              size={18}
                              square
                              className={styles.ava}
                            />
                            <span className={styles.name}>{m.name}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Fragment>
                ))}
              </li>
            );
          })}
        </ul>
      );
  }

  return (
    <section
      className={[styles.block, className ?? ""].join(" ")}
      aria-label={noRoute ? "Наблюдатели" : "Согласование и наблюдатели"}
    >
      <div className={styles.cols}>
        {!noRoute && (
          <div className={styles.col} role="group" aria-label="Согласующие">
            <div className={styles.colHead}>
              <span>Согласующие</span>
              {/* Настройка маршрута — шестерёнкой в заголовке (владелец 30.11.2026). */}
              {onSettings && (
                <button
                  type="button"
                  className={[styles.toggle, styles.gear].join(" ")}
                  aria-label={settingsLabel}
                  title={settingsLabel}
                  onClick={onSettings}
                >
                  <Icon name="settings" size={14} />
                </button>
              )}
              {canToggle && (
                <button
                  type="button"
                  className={styles.toggle}
                  aria-expanded={all}
                  aria-label={
                    all ? "Свернуть маршрут" : "Показать весь маршрут"
                  }
                  title={all ? "Свернуть маршрут" : "Показать весь маршрут"}
                  onClick={() => setAll((v) => !v)}
                >
                  <span className={all ? styles.chevUp : styles.chev}>
                    <Icon name="chevdown" size={14} />
                  </span>
                </button>
              )}
            </div>
            {body}
          </div>
        )}
        <div
          className={[styles.col, styles.colSide].join(" ")}
          role="group"
          aria-label="Наблюдатели"
        >
          <div className={styles.colHead}>
            <span>Наблюдатели</span>
            {watch && (
              <button
                type="button"
                className={styles.watchBtn}
                aria-pressed={watch.on}
                disabled={watch.busy}
                onClick={watch.onToggle}
              >
                На контроле
              </button>
            )}
          </div>
          {observers.length === 0 ? (
            <span className={styles.empty}>Нет наблюдателей</span>
          ) : (
            <ul className={styles.list}>
              {observers.map((o) => (
                <li key={o.key} className={styles.row}>
                  <Avatar
                    name={o.name}
                    src={o.photo ?? undefined}
                    size={18}
                    square
                    className={styles.ava}
                  />
                  <span className={styles.name}>{o.name}</span>
                  {o.ack && (
                    <span
                      role="img"
                      aria-label="Ознакомлен(а)"
                      title="Ознакомлен(а)"
                    >
                      👍
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
