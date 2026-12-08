/**
 * @wowhaus-24/forms-react — платформа «Формы» WH-24, Этап 1.
 *
 * Слой без React (types/conditions/validate/api) и React-рендер записей.
 * Без роутинга, навигации и chrome страницы — это забота модуля-хоста:
 * записи формы рендерятся как обычная страница ОУП/АХО/HR.
 */
export * from './types.js'
export { evaluate, isEmptyValue, resolveValue, todayMsk, UnknownOpError } from './conditions/conditions.js'
export type { Env, Values } from './conditions/conditions.js'
export { visibility, fieldVisibility, fieldRequirement } from './conditions/visibility.js'
export {
  applyFills,
  applyFillsOnChange,
  checkRules,
  fillTargets,
  ruleViolationMessage,
  visibleIfMap,
} from './conditions/rules.js'
export type { RuleViolation } from './conditions/rules.js'
export { allRules, ruleScenarios, runScenario, ruleStatuses, scenarioFields } from './conditions/simulate.js'
export type {
  RuleKind,
  RuleRef,
  RuleScenario,
  ScenarioResult,
  SampleValues,
  SimulateOptions,
  RuleState,
  RuleStatus,
} from './conditions/simulate.js'
export { conditionOps, opLabel, opTakesValue, opTakesList } from './conditions/ops.js'
export { describeCondition, describeGroup } from './conditions/describe.js'
export { validateRecord, isEmpty } from './validate.js'
export { normalize, validateForPublish, visibilityDeps, chainDepth, conditionFieldRefs } from './schema.js'
export { createFormsApi, FormsApiError, commentForm } from './api.js'
export { systemValue, withSystemValues } from './render/system.js'
export type { SystemSource } from './render/system.js'
export type {
  FormsApi,
  FormsApiOptions,
  FormWithSchema,
  FormCatalog,
  RecordRefList,
  UpdateFormBody,
  ListRecordsQuery,
  ListResult,
  CreateFormBody,
  PublishResult,
  PyrusImportBody,
  PyrusImportResult,
  CardSyncResult,
  CardSyncOutcome,
  CardSyncPreview,
  FieldMapResult,
  FieldMapChange,
  MyForm,
} from './api.js'
export {
  pyrusCompat,
  BUILTIN_PYRUS_FIELDS,
  flattenPyrusFields,
  isPyrusPersonType,
  isPyrusStaffPersonType,
  pyrusResponsibleCompat,
  pyrusStepCompat,
  PYRUS_TASK_RESPONSIBLE,
  PYRUS_TASK_STEP,
  isPyrusValuelessType,
  PYRUS_TYPE_LABEL,
  pyrusTypeLabel,
  takenPyrusFields,
  pyrusStepName,
  findPyrusField,
  pyrusChoices,
  withoutPyrus,
} from './pyrusMapping.js'
export type {
  PyrusSchemaField,
  FlatPyrusField,
  PyrusFormSchema,
  PyrusOption,
  PyrusUnavailable,
} from './pyrusMapping.js'

// React-рендер записи: реестр контролов по типу поля + тело формы.
export { fieldRegistry, FieldControl } from './render/registry.js'
export type {
  ContactsControlProps,
  CounterpartyControlProps,
  FieldRenderer,
  FieldRenderProps,
  RenderContext,
  RenderMode,
} from './render/registry.js'
// Поле «Контрагент» — общий компонент поверх справочника хоста (29.11.2026).
export {
  CounterpartyPicker,
  counterpartyCard,
  counterpartyMeta,
  createCounterpartyControl,
} from './counterparty/CounterpartyPicker.js'
export type { CounterpartyDirectory, CounterpartyEntry, CounterpartyKind } from './counterparty/CounterpartyPicker.js'
export { FormRenderer, errorsByField, visibleFields, ruleFillsAfterChange } from './render/FormRenderer.js'
export type { FormRendererProps, FieldErrors } from './render/FormRenderer.js'
export {
  formatValue,
  formatNumber,
  formatMoney,
  formatDate,
  formatDateTime,
  formatSize,
  optionLabel,
  fieldOptions,
  catalogOptions,
  catalogsToContext,
  initials,
  isBlank,
  isNumericType,
  plural,
} from './render/format.js'
export type { FormatContext } from './render/format.js'

// Страницы записей (экраны B и C): без роутинга и chrome — контейнер даёт хост.
export { FormRecordsPage } from './pages/FormRecordsPage.js'
export type { FormRecordsPageProps } from './pages/FormRecordsPage.js'
export { FormRecordView } from './pages/FormRecordView.js'
export type { FormRecordViewProps } from './pages/FormRecordView.js'
export { FormRecordEditor } from './pages/FormRecordEditor.js'
export type { FormRecordEditorProps } from './pages/FormRecordEditor.js'
export { RecordHistory, RecordHistoryEntryView } from './pages/RecordHistory.js'
export type { RecordHistoryProps } from './pages/RecordHistory.js'
export { Pager, pageItems } from './pages/Pager.js'
export type { PagerProps } from './pages/Pager.js'
export { StatusPill, statusLabel, DEFAULT_RECORD_STATUSES } from './pages/StatusPill.js'
export type { StatusPillProps, StatusTone, StatusLabel } from './pages/StatusPill.js'
export { StateBox, Skeleton, Banner } from './pages/states.js'
export type { StateBoxProps, BannerProps } from './pages/states.js'

// Лента записи (панель комментария как в Pyrus): сообщения, маршрут, действия.
export { RecordChat } from './chat/RecordChat.js'
export type { RecordChatProps } from './chat/RecordChat.js'
export { Markup, parseInline, parseBlocks } from './chat/markup.js'
export { FormRouteEditor } from './chat/FormRouteEditor.js'
export { ApproverPicker } from './chat/ApproverPicker.js'
export type { FormRouteEditorProps } from './chat/FormRouteEditor.js'
export { formatMinutes, parseMinutes, CHOICE_LABEL, mentionsAi, routeStages, routeAllowsEdit, isInitStep, ROUTE_INIT_STAGE, ROUTE_INIT_STEP_ID, DEPT_PREFIX, RESPONSIBLE, deptOf } from './chat/logic.js'

// Формулы (шаг 2 типов полей): TS-порт internal/formula, фикстуры общие с Go.
export {
  parseFormula,
  formulaRefs,
  evaluateFormula,
  formulaScope,
  formulaOrder,
  computeFormulas,
  formulaConfigOf,
  FormulaParseError,
  FORMULA_FUNCTIONS,
} from './formula/formula.js'
export type { FormulaExpr, FormulaRef, FunctionDoc } from './formula/formula.js'

// Единые карточки (01.12.2026): блок и решения маршрута для лида и проекта.
export { routeApprovalSteps } from './chat/RouteBar.js'
export { RecordDecisionActions } from './chat/RecordDecisionActions.js'
export type { RecordDecision } from './chat/recordSlots.js'
export { myDecisionStep, availableChoices, returnTargets } from './chat/logic.js'
