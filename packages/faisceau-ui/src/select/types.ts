import type * as select from '@zag-js/select'
import type { FuiController } from '../types.ts'

/** A single selectable option. */
export interface SelectItem {
  /** Submitted form value and selection key. Must be non-empty. */
  value: string
  /** Text shown in the list and the trigger. */
  label: string
  disabled?: boolean
}

export type SelectItems = ReadonlyArray<SelectItem>

/** Item list, or a tracked getter returning one. */
export type MaybeSelectItems = SelectItems | (() => SelectItems)

/** Component options. The behavioral subset follows the Zag Select props vocabulary. */
export interface SelectProps extends Omit<
  select.Props<SelectItem>,
  'id' | 'ids' | 'collection' | 'getRootNode'
> {
  id?: string
  /** Option list. A getter is read reactively and republished through `setItems` semantics. */
  items: MaybeSelectItems
  /** Trigger text when nothing is selected. @default 'Select an option' */
  placeholder?: string
  /** Renders a clear button inside the trigger. @default false */
  clearable?: boolean
  /**
   * Text of a generated field label. Existing enhancement labels are always adopted and keep
   * their content; a blank, empty, or `null` value never generates an empty label.
   */
  label?: string | null
}

/** Enhancement options. Items come from the markup when omitted. */
export interface EnhanceSelectProps extends Omit<SelectProps, 'items'> {
  items?: MaybeSelectItems
}

export type SelectApi = select.Api<any, SelectItem>

export interface SelectController extends FuiController<SelectApi> {
  /** Replaces the option list used by the machine, the popup and the hidden select. */
  setItems(items: SelectItems): void
}
