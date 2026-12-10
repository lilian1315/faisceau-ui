import { isInternalChangeEvent, markAsInternalChangeEvent } from '@zag-js/dom-query'
import { effect, untracked } from 'faisceau'
import { collectionItems, type FuiCollection } from './collection.ts'
import {
  getOptionId,
  reconcileNativeSelectOptions,
  type NativeEmptySelection,
} from './native-options.ts'

export type { NativeEmptySelection }

/** Form props an adopted native control contributes when the caller leaves them unspecified. */
export interface NativeFormProps {
  name: string | undefined
  form: string | undefined
  disabled: boolean | undefined
  required: boolean | undefined
  autoComplete: string | undefined
  multiple: boolean | undefined
}

export function readNativeFormProps(
  native: HTMLSelectElement,
  options: Partial<NativeFormProps>,
): NativeFormProps {
  return {
    name: options.name ?? (native.name || undefined),
    form: options.form ?? native.getAttribute('form') ?? undefined,
    disabled: options.disabled ?? native.disabled,
    required: options.required ?? native.required,
    autoComplete: options.autoComplete ?? native.getAttribute('autocomplete') ?? undefined,
    multiple: options.multiple ?? native.multiple,
  }
}

export function readValue(native: HTMLSelectElement): string[] {
  return [
    ...new Set(
      Array.from(native.selectedOptions)
        .filter(
          (option) =>
            !option.hasAttribute('data-placeholder') &&
            (native.multiple || getOptionId(option) !== ''),
        )
        .map(getOptionId),
    ),
  ]
}

export function writeValue(
  native: HTMLSelectElement,
  value: readonly string[],
  empty: NativeEmptySelection = 'placeholder',
): void {
  if (empty === 'none' && !native.multiple && value.length === 0) {
    native.selectedIndex = -1
    return
  }
  for (const option of native.options)
    option.selected =
      (!option.hasAttribute('data-placeholder') && value.includes(getOptionId(option))) ||
      (empty === 'placeholder' && !value.length && getOptionId(option) === '')
  if (!value.length && !native.querySelector('option[value=""]')) native.selectedIndex = -1
}

/** Complete Zag's change-only notification with input, without echoing autofill. */
export function bindNativeEvents(options: {
  native: HTMLSelectElement
  getValue: () => string[]
  setValue: (value: string[]) => void
  focus: () => void
  writeValue: (value: string[]) => void
  normalize: (value: string[], previous: string[]) => string[]
}): () => void {
  const { native, getValue, setValue, focus, writeValue: write, normalize } = options
  let externalValue: string[] | undefined
  const onEvent = (event: Event) => {
    if (!isInternalChangeEvent(event)) {
      const value = normalize(readValue(native), getValue())
      if (!sameValues(value, getValue())) {
        externalValue = value
        setValue(value)
      }
      write(value)
      return
    }
    if (event.type !== 'change') return
    // Zag's Select writes using option.value. Restore selection by data-id
    // before native listeners read the control or construct FormData.
    write(getValue())
    if (externalValue && sameValues(externalValue, getValue())) {
      externalValue = undefined
      event.stopImmediatePropagation()
      return
    }
    externalValue = undefined
    native.dispatchEvent(
      markAsInternalChangeEvent(new Event('input', { bubbles: true, composed: true })),
    )
  }
  const onInvalid = (event: Event) => {
    event.preventDefault()
    focus()
  }
  native.addEventListener('input', onEvent, true)
  native.addEventListener('change', onEvent, true)
  native.addEventListener('invalid', onInvalid)
  native.addEventListener('focus', onInvalid)
  return () => {
    native.removeEventListener('input', onEvent, true)
    native.removeEventListener('change', onEvent, true)
    native.removeEventListener('invalid', onInvalid)
    native.removeEventListener('focus', onInvalid)
  }
}

/** Compare machine values independently of native option order. */
export function sameValues(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value) => right.includes(value))
}

interface NativeCollectionState {
  native: HTMLSelectElement
  getCollection(): FuiCollection
  getValue(): string[]
  setValue(value: string[]): void
}

/**
 * Reconcile the authoritative collection, then prune only removed selections.
 *
 * Pruning runs on published values rather than inside the collection effect: a
 * machine transition sent in the same tick is applied after that effect, so the
 * value read there can still be the pre-transition one.
 */
export function syncNativeCollection(
  options: NativeCollectionState & {
    placeholder: string
    empty?: NativeEmptySelection
    writeValue(value: string[]): void
    onValueRemoved?(): void
    watchValue?(onValue: (value: string[]) => void): () => void
  },
): () => void {
  const prune = (value: string[]): void => {
    const next = value.filter((entry) => options.getCollection().has(entry))
    options.writeValue(next)
    if (next.length !== value.length) {
      options.setValue(next)
      options.onValueRemoved?.()
    }
  }

  let active = true
  let scheduled = 0
  const pruneWhenSettled = (value: string[]): void => {
    const run = ++scheduled
    queueMicrotask(() => {
      if (!active || run !== scheduled) return
      untracked(() => {
        // A transition sent in the same tick lands after this value was
        // published. Skip the prune when the machine moved on; the newer value
        // schedules its own pass.
        if (!sameValues(options.getValue(), value)) return
        prune(value)
      })
    })
  }

  let initial = true
  const stopCollection = effect(() => {
    const source = options.getCollection()
    if (initial) {
      initial = false
      return
    }
    reconcileNativeSelectOptions(
      options.native,
      collectionItems(source),
      options.placeholder,
      options.empty ?? 'placeholder',
    )
    if (options.watchValue === undefined) prune(options.getValue())
  })

  const stopValue = options.watchValue?.((value) => pruneWhenSettled(value)) ?? (() => {})
  return () => {
    stopValue()
    stopCollection()
  }
}

/** After reset, keep only defaults that still exist in the full collection. */
export function trackCollectionReset(
  options: NativeCollectionState & {
    initialValue?: readonly string[]
    writeValue?(value: string[]): void
  },
): () => void {
  const form = options.native.form
  let active = true
  const onReset = (event: Event) => {
    queueMicrotask(() => {
      if (!active || event.defaultPrevented) return
      const previous = options.getValue()
      const next = (options.initialValue ?? previous).filter((value) =>
        options.getCollection().has(value),
      )
      if (!sameValues(previous, next)) options.setValue(next)
      options.writeValue?.(next)
    })
  }
  form?.addEventListener('reset', onReset)
  return () => {
    active = false
    form?.removeEventListener('reset', onReset)
  }
}
