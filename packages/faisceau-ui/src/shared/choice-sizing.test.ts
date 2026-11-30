import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createSelect, enhanceSelect } from '../select/select.ts'
import { createCombobox, enhanceCombobox } from '../combobox/combobox.ts'

const items = [
  { value: 'one', label: 'One', description: 'First option' },
  { value: 'two', label: 'Two' },
]
const controllers: { destroy(): void }[] = []
afterEach(() => {
  controllers.splice(0).forEach((controller) => controller.destroy())
  document.body.replaceChildren()
})

describe('Select and Combobox sizing', () => {
  it.each(['create', 'enhance'] as const)(
    'shares dimensions for corresponding parts (%s)',
    async (mode) => {
      const selectRoot = document.createElement('div')
      selectRoot.className = 'fui-select'
      selectRoot.innerHTML = '<select class="fui-select-native-select"></select>'
      const comboboxRoot = document.createElement('div')
      comboboxRoot.className = 'fui-combobox'
      comboboxRoot.innerHTML = '<select class="fui-combobox-native-select"></select>'
      if (mode === 'enhance') document.body.append(selectRoot, comboboxRoot)
      const props = { items, label: 'Value', description: 'Help', defaultValue: ['one'] }
      const select =
        mode === 'create'
          ? createSelect({ ...props, clearable: true }).mount(document.body)
          : enhanceSelect(selectRoot, { ...props, clearable: true })
      controllers.push(select)
      const combobox =
        mode === 'create'
          ? createCombobox(props).mount(document.body)
          : enhanceCombobox(comboboxRoot, props)
      controllers.push(combobox)
      select.api.get().setOpen(true)
      combobox.api.get().setOpen(true)
      const part = (root: HTMLElement, prefix: string, name: string) =>
        root.querySelector<HTMLElement>(`.fui-${prefix}-${name}`)!
      await vi.waitFor(() => {
        for (const name of [
          'control',
          'content',
          'item',
          'item-description',
          'item-indicator',
          'clear-trigger',
        ]) {
          const a = part(select.root, 'select', name).getBoundingClientRect()
          const b = part(combobox.root, 'combobox', name).getBoundingClientRect()
          expect(a.width).toBeCloseTo(b.width, 0)
          expect(a.height).toBeCloseTo(b.height, 0)
        }
      })
    },
  )

  it.each([false, true])(
    'matches the entire control width on resize (aligned: %s)',
    async (aligned) => {
      const select = createSelect({
        items,
        label: 'Select',
        clearable: true,
        defaultValue: ['one'],
        alignItemWithTrigger: aligned,
      }).mount(document.body)
      const combobox = createCombobox({ items, label: 'Combobox', defaultValue: ['one'] }).mount(
        document.body,
      )
      controllers.push(select, combobox)
      for (const [controller, prefix] of [
        [select, 'select'],
        [combobox, 'combobox'],
      ] as const) {
        Object.assign(controller.root.style, {
          position: 'fixed',
          top: '180px',
          left: '40px',
          maxInlineSize: 'none',
        })
        controller.api.get().setOpen(true)
        for (const width of [120, 280, 420]) {
          controller.root.style.width = `${width}px`
          await vi.waitFor(() => {
            const control = controller.root
              .querySelector(`.fui-${prefix}-control`)!
              .getBoundingClientRect()
            const popup = controller.root
              .querySelector(`.fui-${prefix}-content`)!
              .getBoundingClientRect()
            expect(control.width).toBe(width)
            expect(popup.width).toBeCloseTo(control.width, 0)
          })
        }
        controller.api.get().setOpen(false)
      }
    },
  )
})
