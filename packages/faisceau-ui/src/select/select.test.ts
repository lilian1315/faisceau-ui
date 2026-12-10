import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { signal } from 'faisceau'
import { createSelect, enhanceSelect } from './select.tsx'
import type { SelectController, SelectItem } from './types.ts'

const NATIVE_MARKUP = `
  <label for="country">Country</label>
  <select id="country" name="country">
    <option value="fr">France</option>
    <option value="be" selected>Belgium</option>
    <option value="ch" disabled>Switzerland</option>
  </select>
`

const COUNTRY_ITEMS: SelectItem[] = [
  { value: 'fr', label: 'France' },
  { value: 'be', label: 'Belgium' },
  { value: 'ch', label: 'Switzerland', disabled: true },
]

const controllers: SelectController[] = []

function track(controller: SelectController): SelectController {
  controllers.push(controller)
  return controller
}

function mountRoot(markup = NATIVE_MARKUP): HTMLElement {
  const root = document.createElement('div')
  root.className = 'fui-select'
  root.innerHTML = markup
  document.body.append(root)
  return root
}

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.destroy()
  document.body.replaceChildren()
})

async function flushMachine(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

describe('Select enhancement structure', () => {
  it('requires the documented root and native select before mutating', () => {
    const root = document.createElement('div')
    root.innerHTML = NATIVE_MARKUP
    document.body.append(root)
    const withoutRootClass = root.outerHTML

    expect(() => enhanceSelect(root)).toThrow(/fui-select/)
    expect(root.outerHTML).toBe(withoutRootClass)

    root.className = 'fui-select'
    root.querySelector('select')!.remove()
    const withoutSelect = root.outerHTML

    expect(() => enhanceSelect(root)).toThrow(/exactly one direct-child native/)
    expect(root.outerHTML).toBe(withoutSelect)
    expect(root.querySelector('.fui-select-control')).toBeNull()
  })

  it('requires the native select as a direct child and never keeps a second control', () => {
    const nested = document.createElement('div')
    nested.className = 'fui-select'
    nested.innerHTML = `<label for="country">Country</label><div><select id="country"><option value="fr">France</option></select></div>`
    document.body.append(nested)

    expect(() => enhanceSelect(nested)).toThrow(/direct child/)
    expect(nested.querySelector('.fui-select-control')).toBeNull()

    const duplicated = document.createElement('div')
    duplicated.className = 'fui-select'
    duplicated.innerHTML = `<label for="country">Country</label><select id="country"><option value="fr">France</option></select><select id="other"><option value="be">Belgium</option></select>`
    document.body.append(duplicated)

    expect(() => enhanceSelect(duplicated)).toThrow(/exactly one direct-child native/)
    expect(duplicated.querySelectorAll('select')).toHaveLength(2)
  })

  it('rejects ambiguous labels and labels that reference another control', () => {
    const duplicated = mountRoot(`
      <label for="country">Country</label>
      <label for="country">Region</label>
      <select id="country" name="country"><option value="fr">France</option></select>
    `)
    expect(() => enhanceSelect(duplicated)).toThrow(/at most one direct-child <label>/)
    expect(duplicated.querySelector('.fui-select-control')).toBeNull()

    const mismatched = mountRoot(`
      <label for="elsewhere">Country</label>
      <select id="country" name="country"><option value="fr">France</option></select>
    `)
    expect(() => enhanceSelect(mismatched)).toThrow(/does not reference/)
    expect(mismatched.querySelector('.fui-select-control')).toBeNull()
  })
})

describe('Select labels', () => {
  it('generates a label in build mode only for usable text', () => {
    const generated = track(
      createSelect({ label: 'Country', items: COUNTRY_ITEMS }).mount(document.body),
    )
    expect(generated.root.querySelector('.fui-field-label')!.textContent).toBe('Country')

    for (const label of ['', '   ', null, undefined]) {
      const controller = track(createSelect({ label, items: COUNTRY_ITEMS }).mount(document.body))
      expect(controller.root.querySelector('.fui-field-label')).toBeNull()
      controller.destroy()
    }
  })

  it('adopts an existing label even when it is empty', () => {
    const root = mountRoot(`
      <label class="fui-field-label" for="country"></label>
      <select id="country" name="country"><option value="fr">France</option></select>
    `)
    const label = root.querySelector('label')!
    const controller = track(enhanceSelect(root, { label: 'Ignored fallback' }))

    expect(root.querySelector('label')).toBe(label)
    expect(label.textContent).toBe('')
    expect(label.id).not.toBe('')
    expect(controller.root.querySelectorAll('.fui-field-label')).toHaveLength(1)
  })

  it('generates a label during enhancement only for usable text', () => {
    const markup = `<select name="country"><option value="fr">France</option></select>`

    const generated = track(enhanceSelect(mountRoot(markup), { label: 'Country' }))
    expect(generated.root.querySelector('.fui-field-label')!.textContent).toBe('Country')

    const omitted = track(enhanceSelect(mountRoot(markup), { label: '   ' }))
    expect(omitted.root.querySelector('.fui-field-label')).toBeNull()

    const missing = track(enhanceSelect(mountRoot(markup)))
    expect(missing.root.querySelector('.fui-field-label')).toBeNull()
  })

  it('names the trigger without referencing a missing label', () => {
    const root = mountRoot(
      `<select name="country" aria-label="Country"><option value="fr">France</option></select>`,
    )
    const controller = track(enhanceSelect(root))
    const trigger = root.querySelector('.fui-select-trigger')!
    const nativeSelect = root.querySelector('select')!

    expect(controller.api.get().value).toEqual(['fr'])
    expect(trigger.getAttribute('aria-label')).toBe('Country')
    expect(trigger.hasAttribute('aria-labelledby')).toBe(false)
    expect(nativeSelect.getAttribute('aria-label')).toBe('Country')
    expect(nativeSelect.hasAttribute('aria-labelledby')).toBe(false)
  })

  it('keeps the trigger labelled by the generated or adopted label', () => {
    const created = track(
      createSelect({ label: 'Country', items: COUNTRY_ITEMS }).mount(document.body),
    )
    const createdLabel = created.root.querySelector('.fui-field-label')!
    const createdTrigger = created.root.querySelector('.fui-select-trigger')!

    expect(createdTrigger.getAttribute('aria-labelledby')).toBe(createdLabel.id)

    const root = mountRoot()
    const enhanced = track(enhanceSelect(root))
    const label = root.querySelector('label')!

    expect(root.querySelector('.fui-select-trigger')!.getAttribute('aria-labelledby')).toBe(
      label.id,
    )
    expect(enhanced.api.get().value).toEqual(['be'])
  })
})

describe('Select enhancement', () => {
  it('adopts the existing root, label, native select and options', () => {
    const root = mountRoot()
    const label = root.querySelector('label')!
    const nativeSelect = root.querySelector('select')!
    const options = [...nativeSelect.options]

    const controller = track(enhanceSelect(root))

    expect(controller.root).toBe(root)
    expect(root.querySelector('label')).toBe(label)
    expect(root.querySelector('select')).toBe(nativeSelect)
    expect(root.querySelectorAll('select')).toHaveLength(1)
    for (const [index, option] of options.entries()) {
      expect(nativeSelect.options[index]).toBe(option)
    }
    expect(nativeSelect.id).toBe('country')
    expect(nativeSelect.name).toBe('country')
    expect(label.htmlFor).toBe('country')
    expect(label.classList.contains('fui-field-label')).toBe(true)
    expect(nativeSelect.classList.contains('fui-select-native-select')).toBe(true)
    expect(root.querySelector('.fui-select-control')).not.toBeNull()
  })

  it('reads items, initial selection and disabled options from the native control', () => {
    const root = mountRoot()
    const controller = track(enhanceSelect(root))
    const nativeSelect = root.querySelector('select')!

    expect(controller.api.get().value).toEqual(['be'])
    expect(controller.api.get().selectedItems.map((item) => item.label)).toEqual(['Belgium'])
    expect(nativeSelect.value).toBe('be')
    expect(root.querySelector('.fui-select-value')!.textContent).toBe('Belgium')

    const rows = [...root.querySelectorAll<HTMLElement>('.fui-select-item')]

    expect(rows.map((row) => row.dataset.value)).toEqual(['fr', 'be', 'ch'])
    expect(rows[1].dataset.state).toBe('checked')
    expect(rows[2].hasAttribute('data-disabled')).toBe(true)
  })

  it('builds the same anatomy in create and enhance modes', () => {
    const enhanced = mountRoot()
    track(enhanceSelect(enhanced))
    const created = track(
      createSelect({
        label: 'Country',
        name: 'country',
        items: COUNTRY_ITEMS,
        defaultValue: ['be'],
      }).mount(document.body),
    )

    const parts = [
      '.fui-field-label',
      '.fui-select-control',
      '.fui-select-trigger',
      '.fui-select-value',
      '.fui-select-indicator',
      '.fui-select-positioner',
      '.fui-select-content',
      '.fui-select-list',
      'select.fui-select-native-select',
      '.fui-select-item',
    ]

    for (const part of parts) {
      expect(enhanced.querySelector(part)).not.toBeNull()
      expect(created.root.querySelector(part)).not.toBeNull()
    }

    expect(enhanced.querySelector('.fui-select-value')!.textContent).toBe('Belgium')
    expect(created.root.querySelector('.fui-select-value')!.textContent).toBe('Belgium')
  })

  it('generates the optional clear trigger and hides it without a selection', async () => {
    const root = mountRoot()
    const controller = track(enhanceSelect(root, { clearable: true }))
    const clearTrigger = root.querySelector<HTMLElement>('.fui-select-clear-trigger')!

    expect(clearTrigger).not.toBeNull()
    expect(clearTrigger.hidden).toBe(false)

    controller.api.get().clearValue()
    await flushMachine()
    expect(clearTrigger.hidden).toBe(true)
  })

  it('keeps the machine, rows and native options in sync', async () => {
    const onValueChange = vi.fn()
    const root = mountRoot()
    const controller = track(enhanceSelect(root, { onValueChange }))
    const nativeSelect = root.querySelector('select')!
    await flushMachine()

    const nativeChanges = vi.fn()
    nativeSelect.addEventListener('change', nativeChanges)

    controller.api.get().setValue(['fr'])
    await flushMachine()

    expect(nativeSelect.value).toBe('fr')
    expect(
      root.querySelector('.fui-select-item[data-value="fr"]')!.getAttribute('data-state'),
    ).toBe('checked')
    expect(nativeChanges).toHaveBeenCalledTimes(1)
    expect(onValueChange).toHaveBeenLastCalledWith(expect.objectContaining({ value: ['fr'] }))

    nativeSelect.value = 'be'
    nativeSelect.dispatchEvent(new Event('change', { bubbles: true }))
    await flushMachine()

    expect(controller.api.get().value).toEqual(['be'])
    expect(root.querySelector('.fui-select-value')!.textContent).toBe('Belgium')
    expect(onValueChange).toHaveBeenCalledTimes(2)
    expect(nativeChanges).toHaveBeenCalledTimes(2)
  })

  it('opens the popup from the keyboard in both modes', async () => {
    const enhancedRoot = mountRoot()
    const enhanced = track(enhanceSelect(enhancedRoot))
    const enhancedTrigger = enhancedRoot.querySelector<HTMLButtonElement>('.fui-select-trigger')!

    enhancedTrigger.focus()
    enhancedTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await flushMachine()

    expect(enhanced.api.get().open).toBe(true)

    const created = track(
      createSelect({ label: 'Country', items: COUNTRY_ITEMS }).mount(document.body),
    )
    const createdTrigger = created.root.querySelector<HTMLButtonElement>('.fui-select-trigger')!

    createdTrigger.focus()
    createdTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await flushMachine()

    expect(created.api.get().open).toBe(true)
  })

  it('reconciles native options and prunes removed selections', async () => {
    const root = mountRoot()
    const controller = track(enhanceSelect(root))
    const nativeSelect = root.querySelector('select')!

    controller.setItems([...COUNTRY_ITEMS, { value: 'lu', label: 'Luxembourg' }])
    await flushMachine()

    expect(nativeSelect.querySelector('option[value="lu"]')).not.toBeNull()
    expect(root.querySelectorAll('.fui-select-item')).toHaveLength(4)
    expect(nativeSelect.querySelector('option[value="ch"]')).not.toBeNull()

    controller.setItems([
      { value: 'fr', label: 'France' },
      { value: 'lu', label: 'Luxembourg' },
    ])
    await flushMachine()

    expect(controller.api.get().value).toEqual([])
    expect(nativeSelect.value).toBe('')
    expect(nativeSelect.options).toHaveLength(2)
  })

  it('submits, validates and resets through the adopted native select', async () => {
    const form = document.createElement('form')
    const root = document.createElement('div')
    root.className = 'fui-select'
    root.innerHTML = `
      <label for="country">Country</label>
      <select id="country" name="country" required>
        <option value="fr">France</option>
        <option value="be" selected>Belgium</option>
      </select>
    `
    form.append(root)
    document.body.append(form)

    const controller = track(enhanceSelect(root))
    const nativeSelect = root.querySelector('select')!

    expect(new FormData(form).get('country')).toBe('be')

    controller.api.get().setValue([])
    await flushMachine()
    expect(nativeSelect.value).toBe('')
    expect(nativeSelect.checkValidity()).toBe(false)

    form.reset()
    await flushMachine()
    expect(nativeSelect.value).toBe('be')
    expect(controller.api.get().value).toEqual(['be'])
  })

  it('supports multiple selection through the adopted native select', async () => {
    const form = document.createElement('form')
    const root = document.createElement('div')
    root.className = 'fui-select'
    root.innerHTML = `
      <label for="countries">Countries</label>
      <select id="countries" name="countries" multiple>
        <option value="fr" selected>France</option>
        <option value="be" selected>Belgium</option>
        <option value="ch">Switzerland</option>
      </select>
    `
    form.append(root)
    document.body.append(form)

    const controller = track(enhanceSelect(root))
    const nativeSelect = root.querySelector('select')!

    expect(controller.api.get().value).toEqual(['fr', 'be'])
    expect(new FormData(form).getAll('countries')).toEqual(['fr', 'be'])
    expect(root.querySelector('.fui-select-value')!.textContent).toContain('France')

    nativeSelect.options[2].selected = true
    nativeSelect.dispatchEvent(new Event('change', { bubbles: true }))
    await flushMachine()

    expect(controller.api.get().value).toEqual(['fr', 'be', 'ch'])
  })

  it('keeps the live value and current options and restores presentation on teardown', async () => {
    const root = mountRoot()
    const label = root.querySelector('label')!
    const nativeSelect = root.querySelector('select')!
    const options = [...nativeSelect.options]

    const controller = enhanceSelect(root)
    controller.api.get().setValue(['fr'])
    controller.setItems([...COUNTRY_ITEMS, { value: 'lu', label: 'Luxembourg' }])
    await flushMachine()
    controller.destroy()

    expect(root.querySelector('.fui-select-control')).toBeNull()
    expect(root.querySelector('.fui-select-positioner')).toBeNull()
    expect(root.querySelector('.fui-select-trigger')).toBeNull()
    expect(root.querySelector('label')).toBe(label)
    expect(root.querySelector('select')).toBe(nativeSelect)
    expect(nativeSelect.options[0]).toBe(options[0])
    expect(nativeSelect.value).toBe('fr')
    expect(nativeSelect.querySelector('option[value="lu"]')).not.toBeNull()
    expect(nativeSelect.id).toBe('country')
    expect(nativeSelect.name).toBe('country')
    expect(label.htmlFor).toBe('country')
    expect(label.classList.contains('fui-field-label')).toBe(false)
    expect(nativeSelect.classList.contains('fui-select-native-select')).toBe(false)
    expect(root.hasAttribute('data-scope')).toBe(false)
    expect(nativeSelect.hasAttribute('data-scope')).toBe(false)
    expect(label.hasAttribute('data-scope')).toBe(false)
  })

  it('keeps a multiple selection on teardown', async () => {
    const root = mountRoot(`
      <label for="countries">Countries</label>
      <select id="countries" name="countries" multiple>
        <option value="fr" selected>France</option>
        <option value="be" selected>Belgium</option>
        <option value="ch">Switzerland</option>
      </select>
    `)
    const nativeSelect = root.querySelector('select')!
    const options = [...nativeSelect.options]
    const controller = enhanceSelect(root)

    controller.api.get().setValue(['be', 'ch'])
    controller.setItems([
      { value: 'be', label: 'Belgium' },
      { value: 'ch', label: 'Switzerland' },
      { value: 'lu', label: 'Luxembourg' },
    ])
    await flushMachine()
    controller.destroy()

    expect([...nativeSelect.selectedOptions].map((option) => option.value)).toEqual(['be', 'ch'])
    expect(nativeSelect.options[0]).toBe(options[1])
    expect(nativeSelect.querySelector('option[value="lu"]')).not.toBeNull()
    expect(nativeSelect.hasAttribute('multiple')).toBe(true)
  })

  it('keeps a value set in the same tick as an item change', async () => {
    const before = mountRoot()
    const beforeController = track(enhanceSelect(before))
    beforeController.api.get().setValue(['fr'])
    beforeController.setItems([
      { value: 'fr', label: 'France' },
      { value: 'lu', label: 'Luxembourg' },
    ])

    const after = mountRoot()
    const afterController = track(enhanceSelect(after))
    afterController.setItems([
      { value: 'fr', label: 'France' },
      { value: 'lu', label: 'Luxembourg' },
    ])
    afterController.api.get().setValue(['lu'])
    await flushMachine()

    expect(beforeController.api.get().value).toEqual(['fr'])
    expect(before.querySelector('select')!.value).toBe('fr')
    expect(afterController.api.get().value).toEqual(['lu'])
    expect(after.querySelector('select')!.value).toBe('lu')
  })

  it('guards duplicate enhancement and allows re-enhancement after teardown', () => {
    const root = mountRoot()
    const first = track(enhanceSelect(root))

    expect(() => enhanceSelect(root)).toThrow(/already enhanced/)
    expect(root.querySelectorAll('.fui-select-control')).toHaveLength(1)

    first.destroy()
    const second = track(enhanceSelect(root))

    expect(second.started).toBe(true)
    expect(root.querySelector('.fui-select-control')).not.toBeNull()

    second.destroy()
    second.destroy()
    expect(root.querySelector('.fui-select-control')).toBeNull()
  })

  it('leaves the DOM untouched when enhancement input is invalid', () => {
    const root = mountRoot()
    const before = root.outerHTML

    expect(() =>
      enhanceSelect(root, { items: [{ value: 'fr', label: 'France' }, null as never] }),
    ).toThrow()

    expect(root.outerHTML).toBe(before)
    expect(root.querySelector('.fui-select-control')).toBeNull()

    const controller = track(enhanceSelect(root))
    expect(controller.started).toBe(true)
    expect(root.querySelectorAll('.fui-select-control')).toHaveLength(1)
  })

  it('republishes a reactive item source', async () => {
    const items = signal([{ value: 'fr', label: 'France' }])
    const controller = track(
      createSelect({ label: 'Country', items: () => items.get() }).mount(document.body),
    )

    expect(controller.root.querySelectorAll('.fui-select-item')).toHaveLength(1)

    items.set([
      { value: 'fr', label: 'France' },
      { value: 'be', label: 'Belgium' },
    ])
    await flushMachine()

    expect(controller.root.querySelectorAll('.fui-select-item')).toHaveLength(2)
  })
})

describe('Select lifecycle', () => {
  it('delays build-mode startup until mount()', () => {
    const controller = track(createSelect({ label: 'Country', items: COUNTRY_ITEMS }))

    expect(controller.started).toBe(false)
    expect(controller.root.querySelectorAll('.fui-select-item')).toHaveLength(3)

    controller.mount(document.body)
    expect(controller.started).toBe(true)
  })

  it('supports initially open components', () => {
    const controller = track(
      createSelect({
        label: 'Country',
        items: COUNTRY_ITEMS,
        defaultOpen: true,
      }).mount(document.body),
    )

    expect(controller.api.get().open).toBe(true)
    expect(controller.root.querySelector('.fui-select-content')!.hasAttribute('hidden')).toBe(false)
  })

  it('works in detached trees and inside a shadow root', () => {
    const detached = document.createElement('div')
    detached.className = 'fui-select'
    detached.innerHTML = NATIVE_MARKUP

    const detachedController = track(enhanceSelect(detached))
    expect(detachedController.api.get().value).toEqual(['be'])
    expect(() => detachedController.api.get().setOpen(true)).not.toThrow()

    const host = document.createElement('div')
    document.body.append(host)
    const shadow = host.attachShadow({ mode: 'open' })
    const root = document.createElement('div')
    root.className = 'fui-select'
    root.innerHTML = NATIVE_MARKUP
    shadow.append(root)

    const controller = track(enhanceSelect(root))
    expect(controller.api.get().value).toEqual(['be'])
    expect(root.querySelector('.fui-select-control')).not.toBeNull()
    expect(root.querySelectorAll('select')).toHaveLength(1)
  })

  it('removes its owned root when a created controller is destroyed', () => {
    const controller = createSelect({ label: 'Country', items: COUNTRY_ITEMS }).mount(document.body)
    const root = controller.root

    expect(document.body.contains(root)).toBe(true)
    controller.destroy()
    expect(document.body.contains(root)).toBe(false)
    controller.destroy()
  })
})
