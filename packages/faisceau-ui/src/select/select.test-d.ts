import { expectTypeOf, it } from 'vite-plus/test'
import * as select from '@zag-js/select'
import { createSelect, enhanceSelect } from './select.tsx'
import type { SelectApi, SelectController, SelectItem } from './types.ts'

it('creates a controller with a typed Zag api', () => {
  const items: SelectItem[] = [{ value: 'fr', label: 'France' }]
  const controller: SelectController = createSelect({ items })

  expectTypeOf(controller.root).toEqualTypeOf<HTMLElement>()
  expectTypeOf(controller.api.get()).toEqualTypeOf<SelectApi>()
  expectTypeOf(controller.api.get().selectedItems).toEqualTypeOf<SelectItem[]>()
  expectTypeOf(controller.api.get().value).toEqualTypeOf<string[]>()
  expectTypeOf(controller.setItems).parameter(0).toEqualTypeOf<readonly SelectItem[]>()
})

it('keeps the Zag Select vocabulary on callbacks', () => {
  createSelect({
    items: [{ value: 'fr', label: 'France' }],
    multiple: true,
    defaultValue: ['fr'],
    onValueChange: (details) => {
      expectTypeOf(details.value).toEqualTypeOf<string[]>()
      expectTypeOf(details.items).toEqualTypeOf<SelectItem[]>()
    },
    onHighlightChange: (details) => {
      expectTypeOf(details.highlightedItem).toEqualTypeOf<SelectItem | null>()
    },
  })
})

it('enhances existing markup with optional items', () => {
  const root = document.createElement('div')
  const controller: SelectController = enhanceSelect(root)
  expectTypeOf(controller.started).toEqualTypeOf<boolean>()
})

it('accepts reactive item sources', () => {
  const items = () => [{ value: 'fr', label: 'France' }]
  const controller = createSelect({ items })
  expectTypeOf(controller.api.get()).toMatchTypeOf<select.Api>()
})
