import '../styles/base.scss'
import '../styles/select.scss'

import * as select from '@zag-js/select'
import { effect, signal } from 'faisceau'
import { createElement as h } from '@lilian1315/create-element'
import { createZagMachine } from 'faisceau-zag'
import { captureAttributes, getLookupRoot } from '../shared/dom.ts'
import { createId } from '../shared/id.ts'
import type {
  EnhanceSelectProps,
  MaybeSelectItems,
  SelectApi,
  SelectController,
  SelectItem,
  SelectItems,
  SelectProps,
} from './types.ts'

interface Parts {
  root: HTMLElement
  label: HTMLElement | null
  control: HTMLElement
  trigger: HTMLButtonElement
  value: HTMLElement
  indicator: HTMLElement | null
  clear: HTMLButtonElement | null
  positioner: HTMLElement
  content: HTMLElement
  list: HTMLElement
  nativeSelect: HTMLSelectElement
}

/** Build the complete anatomy. Owned and removed by `destroy()`. */
function buildRoot(props: SelectProps): HTMLElement {
  return (
    <div class="fui-select">
      {props.label !== undefined ? <label class="fui-field-label">{props.label}</label> : null}
      <div class="fui-select-control">
        <button type="button" class="fui-select-trigger">
          <span class="fui-select-value" />
        </button>
        {props.clearable === true ? (
          <button type="button" class="fui-select-clear-trigger" />
        ) : null}
        <span class="fui-select-indicator" />
      </div>
      <div class="fui-select-positioner">
        <div class="fui-select-content">
          <ul class="fui-select-list" />
        </div>
      </div>
      <select class="fui-select-native-select" />
    </div>
  ) as HTMLElement
}

/** Resolve and validate the anatomy after the tree exists. */
function resolveParts(root: HTMLElement): Parts {
  const part = <T extends HTMLElement = HTMLElement>(name: string) => {
    const node = root.querySelector<T>(`.fui-select-${name}`)
    if (!node) throw new Error(`[Faisceau UI] Select is missing .fui-select-${name}.`)
    return node
  }
  return {
    root,
    label: root.querySelector<HTMLElement>('.fui-field-label'),
    control: part('control'),
    trigger: part<HTMLButtonElement>('trigger'),
    value: part('value'),
    indicator: root.querySelector<HTMLElement>('.fui-select-indicator'),
    clear: root.querySelector<HTMLButtonElement>('.fui-select-clear-trigger'),
    positioner: part('positioner'),
    content: part('content'),
    list: part('list'),
    nativeSelect: part<HTMLSelectElement>('native-select'),
  }
}

export function createSelect(props: SelectProps): SelectController {
  if (props.items === undefined) throw new Error('[Faisceau UI] Select requires options.items.')
  const root = buildRoot(props)
  const parts = resolveParts(root)
  return setup(parts, props.items, props, () => root.remove())
}

export function enhanceSelect(root: HTMLElement, props: EnhanceSelectProps = {}): SelectController {
  if (!(root instanceof HTMLElement) || !root.classList.contains('fui-select'))
    throw new Error('[Faisceau UI] Select enhancement requires .fui-select.')

  const trigger = root.querySelector<HTMLButtonElement>('.fui-select-trigger')
  if (!trigger)
    throw new Error('[Faisceau UI] Select enhancement requires a .fui-select-trigger button.')
  if (trigger.tagName !== 'BUTTON')
    throw new Error('[Faisceau UI] The .fui-select-trigger must be a <button>.')

  const generated: Element[] = []
  const restore: (() => void)[] = []
  const list = root.querySelector<HTMLElement>('.fui-select-list')
  const markupItems = list ? readMarkupItems(list) : []
  const items: MaybeSelectItems | undefined =
    props.items ?? (markupItems.length > 0 ? markupItems : undefined)
  if (!items)
    throw new Error(
      '[Faisceau UI] Select enhancement needs options.items or .fui-select-item rows with data-value.',
    )

  const label = root.querySelector<HTMLElement>('.fui-field-label')
  if (label) restore.push(captureAttributes(label))
  restore.push(captureAttributes(root), captureAttributes(trigger))

  let value = trigger.querySelector<HTMLElement>('.fui-select-value')
  if (!value) {
    value = (<span class="fui-select-value" />) as HTMLElement
    trigger.prepend(value)
    generated.push(value)
  }

  let control = trigger.closest<HTMLElement>('.fui-select-control')
  if (!control) {
    const parent = trigger.parentNode!
    const next = trigger.nextSibling
    control = (<div class="fui-select-control" />) as HTMLElement
    parent.replaceChild(control, trigger)
    control.append(trigger)
    generated.push(control)
    restore.push(() => parent.insertBefore(trigger, next))
  }

  let clear = root.querySelector<HTMLButtonElement>('.fui-select-clear-trigger')
  if (clear) {
    const provided = clear
    restore.push(captureAttributes(provided))
    if (provided.parentNode !== control) {
      const parent = provided.parentNode!
      const next = provided.nextSibling
      control.append(provided)
      restore.push(() => parent.insertBefore(provided, next))
    }
  }
  if (props.clearable === true && !clear) {
    clear = (<button type="button" class="fui-select-clear-trigger" />) as HTMLButtonElement
    trigger.after(clear)
    generated.push(clear)
  }

  let indicator = root.querySelector<HTMLElement>('.fui-select-indicator')
  if (!indicator) {
    indicator = (<span class="fui-select-indicator" />) as HTMLElement
    control.append(indicator)
    generated.push(indicator)
  }

  let positioner: HTMLElement
  let content: HTMLElement
  let listHost: HTMLElement
  if (list) {
    restore.push(captureAttributes(list))
    positioner = (<div class="fui-select-positioner" />) as HTMLElement
    content = (<div class="fui-select-content" />) as HTMLElement
    const listParent = list.parentNode!
    const listNext = list.nextSibling
    content.append(list)
    positioner.append(content)
    root.append(positioner)
    generated.push(positioner)
    restore.push(() => listParent.insertBefore(list, listNext))
    listHost = list
  } else {
    listHost = (<ul class="fui-select-list" />) as HTMLElement
    content = (<div class="fui-select-content">{listHost}</div>) as HTMLElement
    positioner = (<div class="fui-select-positioner">{content}</div>) as HTMLElement
    root.append(positioner)
    generated.push(positioner)
  }

  const nativeSelect = (<select class="fui-select-native-select" />) as HTMLSelectElement
  root.append(nativeSelect)
  generated.push(nativeSelect)

  const parts: Parts = {
    root,
    label,
    control,
    trigger,
    value,
    indicator,
    clear,
    positioner,
    content,
    list: listHost,
    nativeSelect,
  }
  const teardown = () => {
    for (const node of generated) node.remove()
    for (const restoreAttributes of restore) restoreAttributes()
  }
  return setup(parts, items, props, teardown).start()
}

function readMarkupItems(list: HTMLElement): SelectItem[] {
  const items: SelectItem[] = []
  for (const row of list.querySelectorAll<HTMLElement>('.fui-select-item')) {
    const value = row.getAttribute('data-value')
    const label = (
      row.querySelector<HTMLElement>('.fui-select-item-text') ?? row
    ).textContent?.trim()
    if (value === null || value === '' || !label) {
      throw new Error('[Faisceau UI] Every .fui-select-item needs a non-empty data-value and text.')
    }
    items.push({ value, label, disabled: row.hasAttribute('data-disabled') })
  }
  return items
}

function normalizeItems(source: SelectItems | (() => SelectItems)): SelectItem[] {
  const raw = typeof source === 'function' ? source() : source
  const seen = new Set<string>()
  const items: SelectItem[] = []
  for (const item of raw) {
    if (typeof item?.value !== 'string' || item.value === '')
      throw new Error('[Faisceau UI] Select item values must be non-empty strings.')
    if (typeof item?.label !== 'string')
      throw new Error('[Faisceau UI] Select item labels must be strings.')
    if (seen.has(item.value)) {
      console.warn(`[Faisceau UI] Duplicate select item value "${item.value}" ignored.`)
      continue
    }
    seen.add(item.value)
    items.push(item)
  }
  return items
}

function setup(
  parts: Parts,
  items: MaybeSelectItems,
  props: SelectProps | EnhanceSelectProps,
  teardown: () => void,
): SelectController {
  const {
    root,
    label,
    control,
    trigger,
    value,
    indicator,
    clear,
    positioner,
    content,
    list,
    nativeSelect,
  } = parts
  const {
    label: labelText,
    clearable: _clearable,
    placeholder = 'Select an option',
    id = createId('select'),
    ...behavior
  } = props

  const collection = signal(select.collection<SelectItem>({ items: normalizeItems(items) }))
  const stopItems =
    typeof items === 'function'
      ? effect(() => {
          collection.set(select.collection<SelectItem>({ items: normalizeItems(items) }))
        })
      : () => {}

  const zag = createZagMachine(
    select.machine as unknown as select.Machine<SelectItem>,
    () => ({
      ...behavior,
      collection: collection.get(),
      id,
      positioning: { getAnchorElement: () => trigger, ...behavior.positioning },
      getRootNode: () => getLookupRoot(root),
      scrollToIndexFn: ({ index }: { index: number }) => {
        list.children[index]?.scrollIntoView({ block: 'nearest' })
      },
    }),
    select.connect,
  )

  const rowDisposers = new Map<string, () => void>()
  const renderRows = (currentItems: SelectItem[]) => {
    for (const dispose of rowDisposers.values()) dispose()
    rowDisposers.clear()
    list.replaceChildren()
    for (const item of currentItems) {
      const row = h('li', {
        class: 'fui-select-item',
        children: h('span', { class: 'fui-select-item-text', children: item.label }),
      })
      const disposeRow = zag.bind(row, (api) => api.getItemProps({ item }))
      const disposeText = zag.bind(row.firstElementChild as HTMLElement, (api) =>
        api.getItemTextProps({ item }),
      )
      rowDisposers.set(item.value, () => {
        disposeRow()
        disposeText()
      })
      list.append(row)
    }
  }

  const optionElements = new Map<string, HTMLOptionElement>()
  const syncNativeSelect = (currentItems: SelectItem[], selected: string[]) => {
    const known = new Set(optionElements.keys())
    for (const item of currentItems) {
      let option = optionElements.get(item.value)
      if (!option) {
        option = h('option', { value: item.value, children: item.label })
        optionElements.set(item.value, option)
        nativeSelect.append(option)
      }
      option.disabled = item.disabled === true
      option.selected = selected.includes(item.value)
      known.delete(item.value)
    }
    for (const stale of known) {
      optionElements.get(stale)?.remove()
      optionElements.delete(stale)
    }
  }

  const stopRows = effect(() => {
    renderRows(collection.get().items)
  })
  const stopSync = effect(() => {
    const api = zag.api.get()
    syncNativeSelect(collection.get().items, api.value)
    value.textContent = api.hasSelectedItems ? api.valueAsString : placeholder
    value.toggleAttribute('data-placeholder-shown', !api.hasSelectedItems)
    clear?.toggleAttribute('hidden', !api.hasSelectedItems)
    if (!api.open) {
      positioner.style.removeProperty('--x')
      positioner.style.removeProperty('--y')
    }
  })

  zag.bind(root, (api) => api.getRootProps())
  zag.bind(control, (api) => api.getControlProps())
  if (label) zag.bind(label, (api) => api.getLabelProps())
  zag.bind(trigger, (api) => {
    const triggerProps = api.getTriggerProps()
    if (label || labelText === undefined) return triggerProps
    return { ...triggerProps, 'aria-labelledby': undefined, 'aria-label': labelText }
  })
  zag.bind(value, (api) => api.getValueTextProps())
  if (indicator) zag.bind(indicator, (api) => api.getIndicatorProps())
  if (clear) zag.bind(clear, (api) => api.getClearTriggerProps())
  zag.bind(positioner, (api) => api.getPositionerProps())
  zag.bind(content, (api) => api.getContentProps())
  zag.bind(list, (api) => api.getListProps())
  zag.bind(nativeSelect, (api) => {
    const { defaultValue: _defaultValue, ...attrs } = api.getHiddenSelectProps()
    return attrs
  })

  let started = false
  let destroyed = false
  const assertAlive = () => {
    if (destroyed) throw new Error('[Faisceau UI] Cannot start or mount a destroyed Select.')
  }
  return {
    root,
    api: zag.api,
    get started() {
      return started && !destroyed
    },
    setItems(next) {
      assertAlive()
      collection.set(select.collection<SelectItem>({ items: normalizeItems(next) }))
    },
    mount(target) {
      assertAlive()
      target.append(root)
      return this.start()
    },
    start() {
      assertAlive()
      if (!started) {
        zag.start()
        started = true
      }
      return this
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      stopRows()
      stopSync()
      stopItems()
      for (const dispose of rowDisposers.values()) dispose()
      rowDisposers.clear()
      zag.destroy()
      teardown()
    },
  }
}
