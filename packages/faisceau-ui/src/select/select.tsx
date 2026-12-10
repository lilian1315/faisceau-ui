import '../styles/base.scss'
import '../styles/select.scss'

import * as select from '@zag-js/select'
import { effect, signal, untracked } from 'faisceau'
import { createZagMachine } from 'faisceau-zag'
import {
  createAnatomy,
  createDisposer,
  discardCleanup,
  type AnatomyTools,
} from 'faisceau-zag/anatomy'
import { collection as zagCollection, collectionItems } from '../shared/collection.ts'
import { getLookupRoot } from '../shared/dom.ts'
import { createId } from '../shared/id.ts'
import { getItemId, normalizeItems, type FuiItem } from '../shared/items.ts'
import {
  getOptionId,
  readNativeItems,
  reconcileNativeSelectOptions,
} from '../shared/native-options.ts'
import {
  bindNativeEvents,
  readNativeFormProps,
  readValue,
  syncNativeCollection,
  trackCollectionReset,
  writeValue,
} from '../shared/native-select.ts'
import {
  SELECT_CLASS,
  SELECT_NATIVE_CLASS,
  selectAnatomy,
  type SelectAnatomyContext,
  type SelectTriggerName,
} from './anatomy.tsx'
import type {
  EnhanceSelectProps,
  MaybeSelectItems,
  SelectApi,
  SelectController,
  SelectItem,
  SelectItems,
  SelectProps,
} from './types.ts'

interface EnhancedSelectStructure {
  readonly root: HTMLElement
  readonly label: HTMLLabelElement | undefined
  readonly nativeSelect: HTMLSelectElement
  readonly nativeId: string | undefined
  readonly nativeName: SelectTriggerName
}

interface HotContext {
  dispose(callback: () => void): void
}

const HOT_CONTROLLERS = Symbol.for('faisceau.select.live-controllers')
const hot = (import.meta as ImportMeta & { hot?: HotContext }).hot
const liveControllers = hotScope()

hot?.dispose(() => {
  for (const controller of liveControllers ?? []) controller.destroy()
  liveControllers?.clear()
})

function hotScope(): Set<SelectController> | undefined {
  if (hot === undefined) return undefined

  const scope = globalThis as unknown as Record<symbol, Set<SelectController> | undefined>
  scope[HOT_CONTROLLERS] ??= new Set()
  return scope[HOT_CONTROLLERS]
}

export function createSelect(props: SelectProps): SelectController {
  return factory(undefined, props)
}

export function enhanceSelect(root: HTMLElement, props: EnhanceSelectProps = {}): SelectController {
  return factory(root, props)
}

function factory(
  root: HTMLElement | undefined,
  options: SelectProps | EnhanceSelectProps,
): SelectController {
  const structure = root === undefined ? undefined : readEnhancedStructure(root)
  const enhanceMode = structure !== undefined
  const placeholder = options.placeholder ?? 'Select an option'
  const clearable = options.clearable === true
  const label = options.label ?? undefined

  if (!enhanceMode && options.items === undefined) {
    throw new Error('[Faisceau UI] Select requires options.items.')
  }

  const initialItems =
    options.items === undefined
      ? normalizeItems(readNativeItems(structure!.nativeSelect))
      : readSelectItems(options.items)

  const known = new Set(initialItems.map(getItemId))
  const requestedValue = options.value ?? options.defaultValue ?? readNativeValue(structure)
  const initialValue = [...requestedValue].filter((value) => known.has(value))

  const collection = signal(zagCollection({ items: initialItems }))
  const stopItems =
    typeof options.items === 'function'
      ? effect(() => {
          collection.set(zagCollection({ items: readSelectItems(options.items!) }))
        })
      : () => {}

  const {
    items: _items,
    label: _label,
    placeholder: _placeholder,
    clearable: _clearable,
    id: requestedId,
    ...behavior
  } = options

  let trigger: HTMLElement | undefined
  const generateLabel = hasLabelText(label)
  const hasLabel = structure?.label !== undefined || generateLabel
  const naming = hasLabel ? undefined : structure?.nativeName

  const context: SelectAnatomyContext = {
    label,
    generateLabel,
    hasLabel,
    naming,
    placeholder,
    clearable,
    items: () => collection.get().items,
    itemKey: getItemId,
    setupNativeSelect: (element, tools) => setupNativeSelect(element as HTMLSelectElement, tools),
  }

  let anatomy: ReturnType<typeof createAnatomy<SelectApi>>
  try {
    anatomy = createAnatomy<SelectApi>({
      description: selectAnatomy(context),
      root: structure?.root,
      document: structure?.root.ownerDocument,
    })
  } catch (error) {
    stopItems()
    throw error
  }

  trigger = anatomy.elements.trigger
  const nativeSelect = anatomy.elements.nativeSelect as HTMLSelectElement | undefined

  if (nativeSelect === undefined) {
    anatomy.destroy()
    stopItems()
    throw new Error('[Faisceau UI] Select anatomy did not resolve a native <select>.')
  }

  const id = requestedId ?? createId('select')
  const nativeId = structure?.nativeId
  const reconcileInitial = !enhanceMode || options.items !== undefined
  const formProps =
    structure === undefined ? {} : readNativeFormProps(structure.nativeSelect, options)

  const zag = createZagMachine(
    select.machine as unknown as select.Machine<SelectItem>,
    () => ({
      ...behavior,
      ...formProps,
      collection: collection.get() as unknown as select.Props<SelectItem>['collection'],
      id,
      ...(nativeId === undefined ? {} : { ids: { hiddenSelect: nativeId } }),
      positioning: {
        getAnchorElement: () => anatomy.elements.trigger ?? null,
        ...behavior.positioning,
      },
      getRootNode: () => getLookupRoot(anatomy.root),
      scrollToIndexFn: (details: { index: number }) => {
        anatomy.elements.list?.children[details.index]?.scrollIntoView({ block: 'nearest' })
      },
      ...(behavior.value === undefined ? { defaultValue: initialValue } : {}),
    }),
    select.connect,
  )

  try {
    anatomy.attach(zag)
  } catch (error) {
    discardCleanup(() => zag.destroy())
    discardCleanup(() => anatomy.destroy())
    discardCleanup(stopItems)
    throw error
  }

  function machineValue(): string[] {
    const value: unknown = zag.service.context.get('value')
    return Array.isArray(value) ? (value as string[]) : []
  }

  function setupNativeSelect(
    native: HTMLSelectElement,
    tools: AnatomyTools<SelectApi>,
  ): () => void {
    // The connected API trails the machine context by a tick, so pruning and
    // reset compare against the context instead of the last published value.
    const getValue = machineValue
    const state = {
      native,
      getCollection: () => collection.get(),
      getValue,
      setValue: (value: string[]) => tools.api.peek().setValue(value),
      writeValue: (value: string[]) => writeValue(native, value, 'none'),
    }

    if (reconcileInitial) {
      reconcileNativeSelectOptions(native, collectionItems(collection.peek()), placeholder, 'none')
    }
    writeValue(native, getValue(), 'none')

    const stopEvents = bindNativeEvents({
      ...state,
      focus: () => trigger?.focus({ preventScroll: true }),
      normalize: (value) => value,
    })
    const stopCollection = syncNativeCollection({
      ...state,
      placeholder,
      empty: 'none',
      watchValue: (onValue) =>
        effect(() => {
          const value = zag.api.get().value
          untracked(() => onValue(value))
        }),
    })

    return () => {
      stopCollection()
      stopEvents()
    }
  }

  let started = false
  let destroyed = false
  let stopReset = (): void => {}
  let stopNativeSync = (): void => {}

  function assertAlive(): void {
    if (destroyed) throw new Error('[Faisceau UI] Cannot start or mount a destroyed Select.')
  }

  const controller: SelectController = {
    root: anatomy.root,
    api: zag.api,
    get started() {
      return started && !destroyed
    },
    setItems(next: SelectItems) {
      assertAlive()
      collection.set(zagCollection({ items: readSelectItems(next) }))
    },
    mount(target: ParentNode) {
      assertAlive()
      target.append(anatomy.root)
      return this.start()
    },
    start() {
      assertAlive()
      if (started) return this

      try {
        anatomy.mount()
        zag.start()
        writeValue(nativeSelect, zag.api.get().value, 'none')
        stopNativeSync = effect(() => {
          const value = zag.api.get().value
          if (!sameNativeValue(nativeSelect, value)) writeValue(nativeSelect, value, 'none')
        })
        stopReset = trackCollectionReset({
          native: nativeSelect,
          getCollection: () => collection.get(),
          getValue: () => zag.api.peek().value,
          setValue: (value) => zag.api.peek().setValue(value),
          writeValue: (value) => writeValue(nativeSelect, value, 'none'),
          initialValue,
        })
        started = true
      } catch (error) {
        discardCleanup(() => controller.destroy())
        throw error
      }

      return this
    },
    destroy() {
      if (destroyed) return
      destroyed = true

      const liveValue = captureSelection(nativeSelect, machineValue())
      const cleanup = createDisposer()
      cleanup.add(() => liveControllers?.delete(controller))
      cleanup.add(stopReset)
      cleanup.add(stopNativeSync)
      cleanup.add(stopItems)
      cleanup.add(() => zag.destroy())
      cleanup.add(() => anatomy.destroy())
      cleanup.add(() => writeValue(nativeSelect, liveValue, 'none'))
      cleanup.run()
    },
  }

  liveControllers?.add(controller)
  if (enhanceMode) controller.start()
  return controller
}

function captureSelection(native: HTMLSelectElement, pending: readonly string[]): string[] {
  const current = readValue(native)
  if (current.length > 0) return current
  const known = new Set(Array.from(native.options, getOptionId))
  return pending.filter((value) => known.has(value))
}

function hasLabelText(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function readSelectItems(source: MaybeSelectItems): FuiItem[] {
  return normalizeItems(typeof source === 'function' ? source() : source)
}

function readNativeValue(structure: EnhancedSelectStructure | undefined): string[] {
  return structure === undefined ? [] : readValue(structure.nativeSelect)
}

function readAuthoredName(nativeSelect: HTMLSelectElement): SelectTriggerName {
  const ariaLabel = nativeSelect.getAttribute('aria-label')
  const ariaLabelledBy = nativeSelect.getAttribute('aria-labelledby')

  if (ariaLabel === null && ariaLabelledBy === null) return undefined

  return {
    ...(ariaLabel === null ? {} : { 'aria-label': ariaLabel }),
    ...(ariaLabelledBy === null ? {} : { 'aria-labelledby': ariaLabelledBy }),
  }
}

function readEnhancedStructure(root: HTMLElement): EnhancedSelectStructure {
  if (!(root instanceof Element)) {
    throw new Error('[Faisceau UI] Select enhancement requires a root element.')
  }

  if (!root.classList.contains(SELECT_CLASS)) {
    throw new Error(`[Faisceau UI] Select enhancement requires the .${SELECT_CLASS} root class.`)
  }

  const children = Array.from(root.children)
  const labels = children.filter((child) => child.localName === 'label')
  const selects = children.filter((child) => child.localName === 'select')

  if (labels.length > 1) {
    throw new Error(
      `[Faisceau UI] .${SELECT_CLASS} accepts at most one direct-child <label>; found ${labels.length}.`,
    )
  }

  if (selects.length !== 1) {
    throw new Error(
      nestedElementHint(root, 'select', selects.length) ??
        `[Faisceau UI] .${SELECT_CLASS} needs exactly one direct-child native <select class="${SELECT_NATIVE_CLASS}">; found ${selects.length}.`,
    )
  }

  if (root.querySelectorAll('select').length !== 1) {
    throw new Error(
      `[Faisceau UI] .${SELECT_CLASS} must contain exactly one native <select>; enhancement never creates a second control.`,
    )
  }

  const label = labels[0] as HTMLLabelElement | undefined
  const nativeSelect = selects[0] as HTMLSelectElement
  const labelFor = label?.htmlFor || undefined

  if (labelFor !== undefined && nativeSelect.id !== '' && labelFor !== nativeSelect.id) {
    throw new Error(
      `[Faisceau UI] <label for="${labelFor}"> does not reference the native select #${nativeSelect.id}.`,
    )
  }

  return {
    root,
    label,
    nativeSelect,
    nativeId: nativeSelect.id || labelFor,
    nativeName: readAuthoredName(nativeSelect),
  }
}

function nestedElementHint(root: HTMLElement, tag: string, directCount: number): string | null {
  if (directCount !== 0) return null
  if (!root.querySelector(tag)) return null

  return `[Faisceau UI] The Select <${tag}> must be a direct child of .${SELECT_CLASS}.`
}

function sameNativeValue(native: HTMLSelectElement, value: readonly string[]): boolean {
  const current = readValue(native)
  return current.length === value.length && current.every((entry) => value.includes(entry))
}
