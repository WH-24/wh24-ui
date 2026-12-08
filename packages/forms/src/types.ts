/**
 * Типы платформы «Формы» — зеркало Go-контракта wh24-forms-api:
 *   internal/schema   → SchemaDocument / Field / Section / TableConfig
 *   internal/conditions → Condition / ConditionGroup / Op
 *   internal/model    → Form / FormVersion / FormRecord / … (json-теги snake_case)
 *   internal/validate → RecordFieldError
 *
 * Правило: имена полей и значения enum'ов совпадают с бэкендом буквально.
 * Расхождение здесь — это баг контракта, а не «удобное» переименование.
 */

// ─── Схема формы (internal/schema) ────────────────────────────────────────

export const FIELD_TYPES = [
  "text",
  "textarea",
  "number",
  "money",
  "date",
  "datetime",
  "checkbox",
  "email",
  "phone",
  "link",
  "select",
  "multiselect",
  "catalog",
  "user",
  "department",
  "table",
  "file",
  "record_ref",
  "contact",
  // Контрагент из общего справочника wowhaus-api (28.11.2026): значение — id,
  // config.fill — текстовые поля под реквизиты (их пишет сервер).
  "counterparty",
  // Типы «до уровня Monday», шаг 1 (06.11.2026, спека в wh24-forms-api
  // docs/superpowers/specs/2026-11-06-field-types-monday-design.md).
  "rating",
  "time",
  "date_range",
  "duration",
  "percent",
  "tags",
  "location",
  "color",
  // Шаг 2 (06.11.2026): вычисляемые. formula — выражение над полями записи,
  // считается сервером и хранится в data; lookup — поле записи-источника
  // через поле «Форма», в data не хранится, приходит в record.lookups.
  "formula",
  "lookup",
  "section",
  "note",
] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

/** Презентационные «поля»: не хранят значение в data, служат только вёрстке. */
export const PRESENTATION_TYPES: readonly FieldType[] = ["section", "note"];

export function isPresentation(t: FieldType): boolean {
  return PRESENTATION_TYPES.includes(t);
}

/**
 * Системные поля записи (schema/system.go, владелец 17.10.2026 — как блок
 * «Системные» в Pyrus). Каждое — не больше одного на форму.
 */
export const SYSTEM_KEYS = [
  "author",
  "responsible",
  "created_at",
  "due",
  "form",
  // 06.11.2026: номер записи и «кто и когда менял последним» — вычисляемые.
  "number",
  "updated_at",
  "updated_by",
] as const;

export type SystemKey = (typeof SYSTEM_KEYS)[number];

/** Тип, которым показывается системное поле (schema.systemTypes). */
export const SYSTEM_FIELD_TYPES: Record<SystemKey, FieldType> = {
  author: "user",
  responsible: "user",
  created_at: "datetime",
  due: "date",
  form: "text",
  number: "number",
  updated_at: "datetime",
  updated_by: "user",
};

/** Вычисляемые: значение из записи (автор, дата создания) и формы (название), в data не хранится. */
export const COMPUTED_SYSTEM_KEYS: readonly SystemKey[] = [
  "author",
  "created_at",
  "form",
  "number",
  "updated_at",
  "updated_by",
];

/**
 * Поле заполняется само и в data его нет (schema.Field.IsComputed):
 * вычисляемое системное или подстановка. Формула сюда НЕ входит — её значение
 * хранится в data, условия и правила по ней работают.
 */
export function isComputedField(f: {
  system?: SystemKey;
  type?: FieldType;
}): boolean {
  return (
    (f.system != null && COMPUTED_SYSTEM_KEYS.includes(f.system)) ||
    f.type === "lookup"
  );
}

/** Типы, допустимые для КОЛОНОК таблицы (schema.tableColumnAllowedTypes). */
export const TABLE_COLUMN_TYPES: readonly FieldType[] = [
  "text",
  "number",
  "money",
  "date",
  "select",
  "checkbox",
  // 06.11.2026: ячейка рендерится тем же реестром, что и поле. catalog —
  // нет: у колонки нет catalog_key, без справочника ячейка непригодна.
  "user",
  "link",
  "rating",
  "percent",
  "duration",
  "date_range",
  "time",
];

/** Типы, из которых можно брать название записи (schema.titleCapableTypes). */
export const TITLE_CAPABLE_TYPES: readonly FieldType[] = [
  "text",
  "select",
  "catalog",
  "user",
];

/** Ширина поля в 12-колоночной сетке (schema.validSpans). */
export type FieldSpan = 3 | 4 | 6 | 12;

export const FIELD_SPANS: readonly FieldSpan[] = [3, 4, 6, 12];

/** Максимальная глубина цепочки visible_if (schema.maxVisibilityChainDepth). */
export const MAX_VISIBILITY_CHAIN_DEPTH = 3;

export type Op =
  | "eq"
  | "ne"
  | "in"
  | "not_in"
  | "empty"
  | "not_empty"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "contains"
  /** Нет подстроки / нет варианта. */
  | "not_contains"
  /** В отрезке [от, до] включительно (числа и даты); value — пара. */
  | "between";

export const OPS: readonly Op[] = [
  "eq",
  "ne",
  "in",
  "not_in",
  "empty",
  "not_empty",
  "gt",
  "gte",
  "lt",
  "lte",
  "contains",
  "not_contains",
  "between",
];

export interface Condition {
  /** id поля (не key): записи и условия ссылаются на поле по id. */
  field: string;
  op: Op;
  value?: unknown;
}

/**
 * Группа условий. Отсутствие группы = поле видно всегда. `all` — все (AND),
 * `any` — хотя бы одно (OR); заданы оба — `all(...) && any(...)`.
 */
/** Вложенная группа — «скобки» в списке условий: «A и (B или C)». Внутри —
 *  только сравнения (вложенность — один уровень, как проверяет сервер). */
export interface NestedConditionGroup {
  all?: Condition[];
  any?: Condition[];
}

/** Элемент списка условий: сравнение или вложенная группа. */
export type ConditionItem = Condition | NestedConditionGroup;

/** Элемент — вложенная группа (нет field). */
export function isNestedGroup(c: ConditionItem): c is NestedConditionGroup {
  return !("field" in c) || (c as Condition).field === undefined;
}

export interface ConditionGroup {
  /** Название правила («Договор для крупных сделок») — только подпись. */
  name?: string;
  all?: ConditionItem[];
  any?: ConditionItem[];
}

/**
 * Правило формы «Если when, то then» (conditions.Rule в forms-api): when
 * выполнено, а then нет — запись не сохраняется. При fill сравнения «=»
 * верхнего уровня then подставляются в поля («Наблюдатель = А»).
 */
export interface FormRule {
  id: string;
  name: string;
  when?: ConditionGroup;
  then?: ConditionGroup;
  fill?: boolean;
  /** Правило выключено, но не удалено: не проверяет и не подставляет. */
  disabled?: boolean;
  /** Что увидит сотрудник, если правило не выполнено (вместо общего текста). */
  message?: string;
}

/** Все сравнения группы, включая вложенные. */
export function conditionLeaves(
  g: ConditionGroup | null | undefined,
): Condition[] {
  const out: Condition[] = [];
  for (const c of [...(g?.all ?? []), ...(g?.any ?? [])]) {
    if (isNestedGroup(c)) out.push(...(c.all ?? []), ...(c.any ?? []));
    else out.push(c);
  }
  return out;
}

export interface SelectOption {
  value: string;
  label: string;
  /** Цвет варианта (ключ палитры SECTION_COLORS): светлый фон значения, цвет иконки. */
  color?: SectionColor;
  /**
   * Иконка варианта — имя из библиотеки иконок хоста (как у иконки формы, напр.
   * «lucide:Flag»). Рисует её хост через RenderContext.OptionIcon; без него — не рисуется.
   */
  icon?: string;
}

// Config — настройки, специфичные для типа. Бэкенд хранит их как opaque JSON
// и заглядывает только в нужные ключи; здесь то же самое: общий тип — словарь,
// типизированные срезы — для конкретных типов поля.
export type FieldConfig = Record<string, unknown>;

export interface SelectConfig {
  options?: SelectOption[];
  /**
   * Варианты — из справочника с этим ключом, а не свои (`options`): справочник —
   * общий список значений полей-списков, переиспользуется в разных формах.
   */
  catalog_key?: string;
}

/** Справочник, из которого поле берёт варианты: поле «Справочник» и списки с `catalog_key`. */
export function catalogKeyOf(
  field: Pick<Field, "type" | "config">,
): string | undefined {
  if (
    field.type !== "catalog" &&
    field.type !== "select" &&
    field.type !== "multiselect"
  )
    return undefined;
  return (field.config as SelectConfig | undefined)?.catalog_key || undefined;
}
export interface NumberConfig {
  min?: number;
  max?: number;
}
export interface MoneyConfig extends NumberConfig {
  currency?: string;
}
export interface TextConfig {
  max_length?: number;
}
export interface CatalogConfig {
  catalog_key?: string;
}
export interface FileConfig {
  max_files?: number;
  /** «Заполнить из счёта» (29.11.2026): куда раскладывать реквизиты счёта (id полей). */
  invoice?: InvoiceTargets;
  /**
   * «ИИ-обработка» (forms-api с 08.12.2026): по кнопке нейросеть читает файл и
   * предлагает значения для полей формы по их названиям.
   */
  ai_fill?: boolean;
}

/** Ответ «ИИ-обработки» файла: значения полей (id → значение) и пояснения. */
export interface AIFillResult {
  values: Record<string, unknown>;
  notes?: string[];
  source?: string;
}

/** Поля формы под реквизиты счёта (schema.InvoiceTargets). */
export interface InvoiceTargets {
  counterparty?: string;
  amount?: string;
  vat?: string;
  title?: string;
}

/** Ответ разбора счёта: значения полей, найденный контрагент, замечания. */
export interface InvoiceExtractResult {
  values: Record<string, unknown>;
  counterparty: CounterpartyCard | null;
  found: {
    inn?: string;
    number?: string;
    date?: string;
    total?: number | null;
    vat?: string;
    source?: string;
    scan?: boolean;
  };
  notes: string[] | null;
}
/**
 * Поле «Форма» (record_ref, schema.RecordRefConfig): ссылка на запись другой
 * формы. Значение — id записи, при multiple — список id. У формы-карточки
 * (проекты, лиды ОУП) id — это id сущности модуля.
 */
/** Результат формулы (formula.Result в Go). */
export const FORMULA_RESULTS = ["number", "money", "text", "date"] as const;
export type FormulaResult = (typeof FORMULA_RESULTS)[number];

/** Поле «Формула» (schema.FormulaConfig). */
export interface FormulaConfig {
  expr: string;
  result: FormulaResult;
  /** Валюта при result = money. */
  currency?: string;
}

/**
 * Поле «Подстановка» (schema.LookupConfig): source_field — id поля «Форма»
 * этой формы (одна запись), target_field — id поля формы-источника.
 * target_type/target_config редактор копирует из поля-источника при выборе —
 * по ним клиент форматирует значение, не загружая чужую схему.
 */
export interface LookupConfig {
  source_field: string;
  target_field: string;
  target_type?: FieldType;
  target_config?: Record<string, unknown>;
}

const FORMULA_RESULT_TYPES: Record<FormulaResult, FieldType> = {
  number: "number",
  money: "money",
  text: "text",
  date: "date",
};

/** Копия поля формулы с типом результата (money — с валютой): формат, выгрузка, операторы условий. */
export function formulaResultField(f: Field): Field {
  if (f.type !== "formula") return f;
  const c = (f.config ?? {}) as Partial<FormulaConfig>;
  const type = FORMULA_RESULT_TYPES[c.result ?? "number"] ?? "number";
  return {
    ...f,
    type,
    config:
      type === "money" && c.currency ? { currency: c.currency } : undefined,
  };
}

/** Поле-источник подстановки в виде, пригодном для formatValue. */
export function lookupTargetField(f: Field): Field {
  const c = (f.config ?? {}) as Partial<LookupConfig>;
  return {
    ...f,
    type: c.target_type ?? "text",
    config: c.target_config as Field["config"],
  };
}

/** Поле «Оценка»: максимум звёзд 2..10 (schema.RatingConfig), без config — RATING_DEFAULT_MAX. */
export interface RatingConfig {
  max?: number;
}
export const RATING_DEFAULT_MAX = 5;
export const RATING_MIN_MAX = 2;
export const RATING_MAX_MAX = 10;
export function ratingMax(field: Pick<Field, "config">): number {
  const m = (field.config as RatingConfig | undefined)?.max;
  return m && m > 0 ? m : RATING_DEFAULT_MAX;
}
/** Значение поля «Период»: ГГГГ-ММ-ДД, start ≤ end. */
export interface DateRangeValue {
  start: string;
  end: string;
}
/** Значение поля «Адрес»: адрес текстом, координаты необязательны. */
export interface LocationValue {
  address: string;
  lat?: number;
  lon?: number;
}
export interface RecordRefConfig {
  form_id?: string;
  multiple?: boolean;
}
/** Вариант поля «Форма» — запись формы-источника (её даёт хост). */
export interface RecordRefOption {
  value: string;
  label: string;
  /** Вторая строка: номер, статус, заказчик. */
  hint?: string;
  /** Куда ведёт ссылка на запись. */
  href?: string;
  /** Закрыта/удалена: показывается у уже выбранного, но в список не попадает. */
  inactive?: boolean;
}
export interface TableColumn {
  id: string;
  key: string;
  label: string;
  type: FieldType;
}
export interface TableConfig {
  columns?: TableColumn[];
  max_rows?: number;
}

// ─── Форма-карточка (internal/schema/binding.go) ─────────────────────────
//
// Карточка записи чужого модуля (проект, лид, ФМ ОУП): форма описывает только
// СТРУКТУРУ, данные живут в модуле-владельце. См. wh24-forms-api
// docs/RECORD-CARDS.md.

/** native — своя колонка сущности (sys_*), custom — jsonb custom по id поля. */
export type FieldStorage = "native" | "custom";

/** Поле Pyrus, с которым связано поле формы (у любой формы). */
export interface PyrusLink {
  /** Поле формы Pyrus; 0 — связь со свойством задачи (`task`). */
  field_id: number;
  /**
   * Свойство задачи Pyrus, а не поле её формы (15.11.2026):
   * `responsible` — ответственный задачи, только у поля «Сотрудник»;
   * `step` — этап маршрута задачи (03.12.2026), у поля «Текст» или «Список»,
   * только из Pyrus к нам.
   */
  task?: "responsible" | "step";
}

/**
 * Форма Pyrus, с которой связана форма (у любой формы, 07.11.2026). У
 * карточки ОУП значения ведёт ОУП, у обычной формы — синхронизация записей с
 * задачами Pyrus в сервисе «Формы».
 */
export interface PyrusFormLink {
  form_id: number;
}

export interface FieldBinding {
  storage: FieldStorage;
  /** value_type реестра ОУП; пусто — по типу поля. */
  value_type?: string;
  options_source?: "manual" | "staff" | "department" | "dict";
  options_ref?: string;
  show_always?: boolean;
  read_modules?: string[];
  write_modules?: string[];
}

export interface DocBinding {
  /** Модуль-хранилище (пока только oup). */
  system: string;
  /** project, lead или id привязки Pyrus пользовательской категории (ФМ). */
  entity: string;
}

/** UNSECTIONED_ID — раздел «без раздела» (section_id NULL в ОУП). */
export const UNSECTIONED_ID = "unsectioned";

export interface Field {
  /** UUID; никогда не переиспользуется, даже после архивации. */
  id: string;
  key: string;
  label: string;
  type: FieldType;
  section_id: string;
  span: FieldSpan;
  required: boolean;
  hint?: string;
  placeholder?: string;
  show_in_list: boolean;
  filterable: boolean;
  archived: boolean;
  config?: FieldConfig;
  visible_if?: ConditionGroup;
  /** Обязательно, когда условие выполнено (и поле видно); при required не нужно. */
  required_if?: ConditionGroup;
  /** Только у формы-карточки: где лежит значение. */
  binding?: FieldBinding;
  /** Системное поле записи (автор, ответственный, дата создания, срок, форма). */
  system?: SystemKey;
  /** Поле Pyrus, с которым связано поле. */
  pyrus?: PyrusLink;
}

export interface Section {
  id: string;
  title: string;
  sort: number;
  /** Цвет-метка секции (ключ палитры SECTION_COLORS); нет — без цвета. */
  color?: SectionColor;
}

/**
 * Палитра цветов секции (и варианта списка, и поля «Цвет»): 30 оттенков. Ключи
 * хранит сервер (forms-api SectionColors), оттенки — здесь. Первые 15 — круг
 * оттенков, дальше промежуточные тона и тёмные: на длинной карточке секций
 * больше, чем ярких цветов, а тёмные читаются как «другая группа» даже рядом.
 * Порядок — порядок свотчей в палитре; новые добавлять в конец, ключи не менять
 * (они записаны в схемах опубликованных форм).
 */
export const SECTION_COLORS = [
  { key: "red", label: "Красный", hex: "#e5484d" },
  { key: "orange", label: "Оранжевый", hex: "#ef6c1a" },
  { key: "brown", label: "Коричневый", hex: "#ad7f58" },
  { key: "yellow", label: "Жёлтый", hex: "#d9a21b" },
  { key: "lime", label: "Салатовый", hex: "#84b52d" },
  { key: "green", label: "Зелёный", hex: "#30a46c" },
  { key: "teal", label: "Бирюзовый", hex: "#12a594" },
  { key: "cyan", label: "Голубой", hex: "#00a2c7" },
  { key: "blue", label: "Синий", hex: "#0090ff" },
  { key: "indigo", label: "Индиго", hex: "#3e63dd" },
  { key: "violet", label: "Фиолетовый", hex: "#8e4ec6" },
  { key: "plum", label: "Сливовый", hex: "#ab4aba" },
  { key: "pink", label: "Розовый", hex: "#d6409f" },
  { key: "crimson", label: "Малиновый", hex: "#e93d82" },
  { key: "gray", label: "Серый", hex: "#8b8d98" },
  { key: "tomato", label: "Томатный", hex: "#e54d2e" },
  { key: "ruby", label: "Рубиновый", hex: "#e54666" },
  { key: "gold", label: "Золотистый", hex: "#978365" },
  { key: "olive", label: "Оливковый", hex: "#7d8f3a" },
  { key: "grass", label: "Травяной", hex: "#46a758" },
  { key: "jade", label: "Нефритовый", hex: "#29a383" },
  { key: "iris", label: "Ирисовый", hex: "#5b5bd6" },
  { key: "magenta", label: "Пурпурный", hex: "#b5179e" },
  { key: "maroon", label: "Бордовый", hex: "#8c1d35" },
  { key: "chocolate", label: "Шоколадный", hex: "#6b3f24" },
  { key: "forest", label: "Тёмно-зелёный", hex: "#1f6b45" },
  { key: "navy", label: "Тёмно-синий", hex: "#1f3a8a" },
  { key: "aubergine", label: "Баклажановый", hex: "#5b2a86" },
  { key: "steel", label: "Стальной", hex: "#5f7a8a" },
  { key: "graphite", label: "Графитовый", hex: "#3f3f46" },
] as const;

export type SectionColor = (typeof SECTION_COLORS)[number]["key"];

/** HEX цвета секции; неизвестный ключ или пусто — undefined (секция без цвета). */
export function sectionColorHex(key: string | undefined): string | undefined {
  return SECTION_COLORS.find((c) => c.key === key)?.hex;
}

export interface SchemaDocument {
  schema_version: number;
  /** id поля, дающего название записи. */
  title_field: string;
  sections: Section[];
  fields: Field[];
  /** Только у формы-карточки: с какой сущностью какого модуля связана форма. */
  binding?: DocBinding;
  /** Форма Pyrus, с которой связана форма. */
  pyrus?: PyrusFormLink;
  /** Правила формы «если …, то …». */
  rules?: FormRule[];
  /**
   * Блоки связанных сущностей карточки (только у формы-карточки): порядок и
   * видимость вкладок (единые карточки, forms-api с 01.12.2026).
   */
  blocks?: Array<{ key: string; hidden?: boolean }>;
}

/** Блокер публикации (schema.ValidationError). */
export interface SchemaValidationError {
  field_id?: string;
  message: string;
}

// ─── Модель (internal/model) ─────────────────────────────────────────────

export type FormStatus = "draft" | "published" | "archived";
/** module — все с доступом к модулю; participants — только участники записи (30.11.2026). */
export type RecordAccess = "module" | "author" | "participants";

export interface Form {
  id: string;
  module_key: string;
  key: string;
  name: string;
  nav_label: string;
  page_title: string;
  description: string;
  icon: string;
  status: FormStatus;
  current_version: number;
  draft_schema: SchemaDocument | null;
  draft_updated_at: string | null;
  draft_updated_by: string | null;
  record_access: RecordAccess;
  /** internal — записи в «Формах»; external — форма-карточка, данные в модуле. */
  data_source?: "internal" | "external";
  /**
   * Чат (лента) записи: true — карточка записи с лентой обсуждения и
   * согласования, false — только форма. Нет поля (старый сервис) — как true.
   */
  chat_enabled?: boolean;
  /**
   * «Отображать статусы согласования»: в карточке записи с лентой — полоса
   * стадий, как у лида: «Инициализация», дальше названия этапов маршрута.
   * Нет поля (старый сервис) — как false.
   */
  route_stages?: boolean;
  /**
   * Наблюдатели каждой новой записи: id сотрудников HR и «dept:<id отдела>»
   * (вкладка «Доступ», forms-api с 30.11.2026). Нет поля — пусто.
   */
  default_watchers?: string[];
  /** Свои администраторы формы: id сотрудников HR (forms-api с 30.11.2026). */
  admins?: string[];
  /**
   * Читатели: id сотрудников HR и «dept:<id отдела>» — видят все записи
   * формы только для чтения без роли в модуле (forms-api с 03.12.2026).
   * Внешних (аутсорс) добавляет только администратор платформы.
   */
  readers?: string[];
  /**
   * Руководители: как читатели видят все записи формы без роли в модуле и
   * ещё пишут в ленту (сообщения и файлы); не правят и не согласуют
   * (forms-api с 08.12.2026).
   */
  heads?: string[];
  /**
   * Инициаторы: id сотрудников HR и «dept:<id отдела>». Пусто — записи
   * заводят все с ролью «Редактирование» в модуле; задано — только они (роль
   * всё равно нужна), администраторы формы и руководители модуля
   * (forms-api с 08.12.2026).
   */
  initiators?: string[];
  /** Маршрут согласования включён (нет поля — включён). */
  route_enabled?: boolean;
  sort_order: number;
  created_by: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export interface FormVersion {
  id: string;
  form_id: string;
  version: number;
  schema: SchemaDocument;
  published_at: string;
  published_by: string;
  change_note: string;
}

/** Значения записи: id поля → значение. Табличное поле — массив строк
 *  (id колонки → значение), файлы — массив id вложений. */
export type RecordData = Record<string, unknown>;

export interface FormRecord {
  id: string;
  form_id: string;
  form_version: number;
  number: number;
  title: string;
  data: RecordData;
  status: string;
  created_by: string;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  /** Значения полей «Подстановка» (id поля → значение); в списке — только у полей с show_in_list. */
  lookups?: Record<string, unknown>;
  /** Задача связанной формы Pyrus, с которой сверяется запись. */
  pyrus_task_id?: number | null;
  /** Подписи значений-ссылок (id → подпись): сотрудники, отделы, справочники,
   *  записи других форм, контрагент, автор (forms-api с 03.12.2026). */
  labels?: Record<string, string>;
}

/** Сверка записей обычной формы с задачами Pyrus (`GET /admin/forms/:id/pyrus-status`). */
export interface PyrusSyncStatus {
  form_id: string;
  pyrus_form_id: number;
  cursor: string | null;
  last_run_at: string | null;
  last_ok_at: string | null;
  /** Ошибка последнего прохода; пусто — прошёл. */
  last_error: string;
  /** Записей заведено из задач / обновлено (с начала сверки этой формы Pyrus). */
  created_total: number;
  updated_total: number;
  /** Записей формы, связанных с задачами. */
  linked: number;
  /** Значения задач, не легшие в записи в последнем проходе. */
  skipped_last: { task_id: number; field_id: string; reason: string }[];
}

export type RecordHistoryAction =
  "created" | "updated" | "deleted" | "restored";

export interface FieldChange {
  from: unknown;
  to: unknown;
}

export interface RecordHistoryEntry {
  id: string;
  record_id: string;
  form_version: number;
  actor: string;
  at: string;
  action: RecordHistoryAction;
  /** id поля → было/стало. */
  changes: Record<string, FieldChange> | null;
}

export interface FormFile {
  id: string;
  record_id: string;
  field_id: string;
  /** Файл приложен к сообщению ленты (field_id тогда пуст). */
  comment_id?: string;
  name: string;
  size: number;
  mime: string;
  uploaded_by: string;
  uploaded_at: string;
  deleted_at: string | null;
}

export interface FileUrl {
  url: string;
  expires_at: string;
}

export interface Catalog {
  id: string;
  key: string;
  name: string;
  columns: unknown;
  display_column: string;
  created_at: string;
  updated_at: string;
  archived: boolean;
}

export interface CatalogItem {
  id: string;
  catalog_id: string;
  values: Record<string, unknown>;
  sort_order: number;
  archived: boolean;
}

export interface AuditLogEntry {
  id: string;
  entity_type: "form" | "catalog";
  entity_id: string;
  actor: string;
  at: string;
  action: string;
  before: unknown;
  after: unknown;
}

/** Опция полей user/department (internal/org.Option). */
export interface OrgOption {
  id: string;
  label: string;
  hint?: string;
  /** Фото сотрудника из HR — кружок в списке записей (правило владельца: аватары из HR). */
  photo?: string;
  /** Учётка IAM сотрудника: по ней системное поле «Автор» (created_by) находит человека. */
  auth_user_id?: string;
  /** Отдел сотрудника (справочник staff): сотрудники отдела-согласующего в блоке согласования. */
  department_id?: string;
  /** Это тот, кто открыл форму (forms-api /options/staff): кнопка «Я» в полях сотрудника. */
  me?: boolean;
  /** Внешний (аутсорс) сотрудник или отдел (wowhaus-api, 03.12.2026). */
  is_external?: boolean;
}

// ─── Ошибки заполнения (internal/validate) ───────────────────────────────

export type RecordErrorCode =
  | "required"
  | "type"
  | "max_length"
  | "min"
  | "max"
  | "format"
  | "not_in_options"
  | "not_in_catalog"
  | "max_files"
  | "max_rows"
  | "unknown_field"
  | "unknown_column";

export interface RecordFieldError {
  field_id?: string;
  code: RecordErrorCode | string;
  /** По-русски, доходит до пользователя как есть. */
  message: string;
  /** Нарушенное правило формы (code «rule»), с 15.11.2026. */
  rule_id?: string;
}

// ─── Доступ ─────────────────────────────────────────────────────────────

/** Локальная роль в сервисе «Формы» (админская часть). */
export type FormsRole = "none" | "view" | "edit" | "manage";

export interface MeAccess {
  role: FormsRole;
}

// ─── Лента записи (панель комментария как в Pyrus) ───────────────────────────

/** Решение согласующего; `revoked` — отзыв своего решения. */
export type ApprovalChoice =
  "approved" | "acknowledged" | "rejected" | "revoked";

export interface ValueChange {
  field_id: string;
  from: unknown;
  to: unknown;
}

export interface Meeting {
  title: string;
  /** RFC3339. */
  starts_at: string;
  ends_at: string;
  url: string;
}

/** Что сделано сообщением кроме текста и файлов. */
export interface CommentActions {
  approval?: {
    step_id: string;
    step_name: string;
    choice: ApprovalChoice;
    approver: string;
    /** «Против» с возвратом: этап, на который запись вернули (нулевой id — «Инициализация»). */
    return_to?: string;
    return_to_name?: string;
  };
  responsible?: ValueChange;
  due?: ValueChange;
  spent_minutes?: number;
  meeting?: Meeting;
  /** Упомянутые сотрудники (id HR). */
  mentions?: string[];
}

export interface RecordComment {
  id: string;
  record_id: string;
  /** Учётка IAM автора (как created_by записи). */
  author: string;
  /** Текст с лёгкой разметкой: **жирный**, _курсив_, ~~зачёркнутый~~, `код`, «- » списки. */
  body: string;
  reply_to: string | null;
  actions: CommentActions;
  created_at: string;
  files: FormFile[];
  /** `ai` — ответ «@ИИ» (author — нулевой UUID); `pyrus` — копия комментария задачи
   *  Pyrus (автор — meta.author_name); у сообщений людей — `user` или пусто. */
  author_kind?: "user" | "ai" | "automation" | "pyrus";
  /** Учётка спросившего — только у ответа ИИ. */
  requested_by?: string | null;
  /** Источники ответа ИИ: только названия и адреса; run_id — запуск в brain-api. */
  meta?: {
    citations?: { n: number; title: string; url: string }[];
    run_id?: string;
    /** Копия из Pyrus: автор, решения/переход этапа подписями, файлы без копии у нас. */
    author_name?: string;
    author_email?: string;
    pyrus_comment_id?: number;
    changes?: string[];
    missing_files?: string[];
  };
}

export type RouteStepState = "passed" | "current" | "rejected" | "pending";

export interface RouteApprover {
  staff_id: string;
  /** Пусто — ещё не решал. */
  choice: "" | Exclude<ApprovalChoice, "revoked">;
  decided_at: string | null;
  /** Это вызывающий: за него можно решать. */
  mine: boolean;
  /** Учётка IAM того, кто решил (у отдела — его сотрудник; forms-api с 30.11.2026). */
  decided_by?: string;
}

export interface RecordRouteStep {
  id: string;
  name: string;
  state: RouteStepState;
  approvers: RouteApprover[];
}

export interface RecordRoute {
  steps: RecordRouteStep[];
  current_step_id: string | null;
  finished: boolean;
}

export interface RecordFeed {
  comments: RecordComment[];
  route: RecordRoute;
  /** «На контроле» у вызывающего. */
  watching: boolean;
  /** Учётки IAM всех «на контроле» — колонка «Наблюдатели» (forms-api с 30.11.2026). */
  watchers?: string[];
  /** id системных полей, которые правит лента; пусто — у формы такого поля нет. */
  fields: { responsible: string; due: string };
  /** Справочник HR недоступен: решения и уведомления сейчас не работают. */
  staff_unavailable?: boolean;
}

/** Этап маршрута формы (настройка). */
export interface FormRouteStep {
  id: string;
  form_id?: string;
  position?: number;
  name: string;
  /** id сотрудников HR. */
  approvers: string[];
}

/** Сообщение ленты: всё, кроме body, необязательно. */
export interface NewComment {
  body?: string;
  reply_to?: string;
  mentions?: string[];
  /** return_to — при «Против»: вернуть запись на этот этап (нулевой id — «Инициализация»). */
  approval?: { step_id: string; choice: ApprovalChoice; return_to?: string };
  /** id сотрудника; '' — снять ответственного. */
  responsible?: string;
  /** ГГГГ-ММ-ДД; '' — снять срок. */
  due?: string;
  spent_minutes?: number;
  meeting?: Meeting;
  files?: File[];
}

/** Поле «Контрагент»: текстовые поля формы под реквизиты (id полей). */
export interface CounterpartyConfig {
  fill?: {
    name?: string;
    inn?: string;
    kpp?: string;
    ogrn?: string;
    address?: string;
  };
}

/** Карточка контрагента, которую отдаёт компонент хоста при выборе. */
export interface CounterpartyCard {
  id: string;
  name: string;
  inn: string;
  kpp?: string;
  ogrn?: string;
  legal_address?: string;
}

/** Запись-ссылка карточки ОУП (лид, проект; forms-api /cards, 30.11.2026). */
export interface CardLink {
  form_id: string;
  record_id: string;
  route_enabled: boolean;
  route: RecordRoute;
  /** Учётки IAM всех «на контроле». */
  watchers: string[];
  watching: boolean;
}

export type CardEntity = "project" | "lead";

/** Тело решения по этапу карточки. */
export interface CardDecisionBody {
  step_id: string;
  choice: "approved" | "rejected" | "revoked";
  body?: string;
  /** «Против» с возвратом: id этапа раньше текущего. */
  return_to?: string;
}
