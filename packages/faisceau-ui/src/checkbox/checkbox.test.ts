import { afterEach, describe, expect, it, vi } from 'vite-plus/test'

import { createCheckbox, enhanceCheckbox } from './checkbox.ts'

afterEach(() => {
  document.body.replaceChildren()
})

describe('Checkbox', () => {
  it('can mount while its target is still detached, as Storybook render requires', () => {
    const host = document.createElement('div')
    const controller = createCheckbox({ label: 'Detached checkbox' })

    expect(() => controller.mount(host)).not.toThrow()
    expect(controller.started).toBe(true)
    controller.destroy()
  })

  it('submits its value through FormData and notifies on change', async () => {
    const onCheckedChange = vi.fn()
    const form = document.createElement('form')
    document.body.append(form)
    const controller = createCheckbox({
      defaultChecked: true,
      label: 'Accept terms',
      name: 'terms',
      onCheckedChange,
      value: 'accepted',
    }).mount(form)
    const input = controller.root.querySelector<HTMLInputElement>('input.fui-checkbox-input')!

    expect(input.checked).toBe(true)
    expect(new FormData(form).get('terms')).toBe('accepted')

    input.click()
    await flushMachine()
    expect(input.checked).toBe(false)
    expect(onCheckedChange).toHaveBeenLastCalledWith({ checked: false })
    controller.destroy()
  })

  it('enhances caller markup, starts immediately, then restores it', async () => {
    const root = document.createElement('label')
    root.className = 'fui-checkbox consumer-root'
    root.innerHTML = `<input type="checkbox" class="fui-checkbox-input" name="newsletter" checked><span class="fui-field-label">Newsletter</span>`
    document.body.append(root)
    const input = root.querySelector<HTMLInputElement>('input')!

    const controller = enhanceCheckbox(root, {})
    expect(controller.started).toBe(true)
    expect(controller.api.get().checked).toBe(true)
    expect(root.querySelector('.fui-checkbox-control')).not.toBeNull()

    input.click()
    await flushMachine()
    expect(controller.api.get().checked).toBe(false)

    controller.destroy()
    expect(root.querySelector('.fui-checkbox-control')).toBeNull()
    expect(root.className).toBe('fui-checkbox consumer-root')
    expect(input.getAttribute('type')).toBe('checkbox')
    expect(input.checked).toBe(false)
  })
})

async function flushMachine(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0))
}
