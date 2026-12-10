import { afterEach, describe, expect, it } from 'vite-plus/test'

import { createAnatomy, jsx } from './index.ts'
import { signal } from 'faisceau'
import type { ZagMachineController } from '../index.ts'

function fakeController<TApi>(initial: TApi) {
  const api = signal(initial)
  const bindings: {
    element: Element
    getter: (api: TApi) => unknown
    disposed: boolean
    dispose: () => void
  }[] = []

  const controller = {
    api,
    service: {},
    bind(element: Element, getter: (api: TApi) => unknown) {
      const binding = {
        element,
        getter,
        disposed: false,
        dispose: () => {
          binding.disposed = true
        },
      }
      bindings.push(binding)
      return binding.dispose
    },
    start() {},
    updateProps() {},
    destroy() {},
  } as unknown as ZagMachineController<any, TApi, any>

  return { controller, api, bindings }
}

afterEach(() => {
  document.body.replaceChildren()
})

describe('anatomy descriptions', () => {
  it('stays inert while the description is created', () => {
    const explode = () => {
      throw new Error('descriptions must not execute callbacks')
    }

    expect(() =>
      jsx('div', {
        class: 'root',
        adopt: 'root',
        bind: explode,
        text: explode,
        hidden: explode,
        setup: explode,
        rows: { items: explode, key: explode, create: explode },
      }),
    ).not.toThrow()
  })
})

describe('anatomy assembly', () => {
  it('assembles generated parts around adopted parts in declared order', () => {
    const root = document.createElement('div')
    root.className = 'root'
    root.innerHTML = '<label class="label">Label</label><select class="native"></select>'
    document.body.append(root)

    const description = jsx('div', {
      class: 'root',
      adopt: 'root',
      children: [
        jsx('label', { class: 'label', adopt: 'required' }),
        jsx('div', { class: 'chrome' }),
        jsx('select', { class: 'native', adopt: 'required' }),
      ],
    })

    const anatomy = createAnatomy({ description, root })
    anatomy.mount()

    expect(Array.from(root.children, (child) => child.className)).toEqual([
      'label',
      'chrome',
      'native',
    ])

    anatomy.destroy()
  })

  it('creates required parts in build mode and adopts them in enhance mode', () => {
    const built = createAnatomy({
      description: jsx('div', {
        class: 'root',
        adopt: 'root',
        children: [jsx('input', { class: 'control', adopt: 'required' })],
      }),
    })

    expect(built.root.querySelector('input.control')).not.toBeNull()
    built.destroy()

    const root = document.createElement('div')
    root.className = 'root'
    root.innerHTML = '<input class="control" value="kept">'
    document.body.append(root)
    const control = root.querySelector('input')!

    const enhanced = createAnatomy({
      description: jsx('div', {
        class: 'root',
        adopt: 'root',
        children: [jsx('input', { class: 'control', adopt: 'required' })],
      }),
      root,
    })
    enhanced.mount()

    expect(root.querySelector('input')).toBe(control)
    expect(control.value).toBe('kept')
    enhanced.destroy()
  })

  it('resolves required and optional parts inside the supplied root', () => {
    const root = document.createElement('div')
    root.className = 'root'
    root.innerHTML = '<input class="control" value="kept">'
    document.body.append(root)
    const control = root.querySelector('input')!
    const before = control.outerHTML

    const anatomy = createAnatomy({
      description: jsx('div', {
        class: 'root',
        adopt: 'root',
        children: [
          jsx('label', { class: 'label', adopt: 'optional', ref: 'label' }),
          jsx('div', { class: 'chrome' }),
          jsx('input', { class: 'control', adopt: 'required', ref: 'control' }),
        ],
      }),
      root,
    })
    anatomy.mount()

    expect(anatomy.root).toBe(root)
    expect(anatomy.elements.control).toBe(control)
    expect(anatomy.elements.label).toBeUndefined()
    expect(root.querySelector('.chrome')).not.toBeNull()
    expect(control.value).toBe('kept')

    anatomy.destroy()

    expect(root.querySelector('.chrome')).toBeNull()
    expect(root.querySelector('input')).toBe(control)
    expect(control.outerHTML).toBe(before)
  })

  it('reconciles reactive attributes and removes stale ones', () => {
    const root = document.createElement('div')
    root.className = 'root'
    document.body.append(root)

    const description = jsx('div', {
      class: 'root',
      adopt: 'root',
      children: [
        jsx('span', {
          class: 'value',
          ref: 'value',
          attrs: (api: { empty?: boolean; count: number }) => ({
            'data-empty': api.empty === true,
            'data-count': api.count,
            'aria-hidden': api.empty === true ? 'true' : null,
          }),
        }),
      ],
    })

    const { controller, api } = fakeController<{ empty?: boolean; count: number }>({ count: 2 })
    const anatomy = createAnatomy<{ empty?: boolean; count: number }>({ description, root })
    anatomy.attach(controller)
    anatomy.mount()

    const value = anatomy.elements.value
    expect(value.getAttribute('data-count')).toBe('2')
    expect(value.hasAttribute('data-empty')).toBe(false)
    expect(value.hasAttribute('aria-hidden')).toBe(false)

    api.set({ empty: true, count: 3 })
    expect(value.getAttribute('data-empty')).toBe('')
    expect(value.getAttribute('aria-hidden')).toBe('true')
    expect(value.getAttribute('data-count')).toBe('3')

    api.set({ count: 3 })
    expect(value.hasAttribute('data-empty')).toBe(false)
    expect(value.hasAttribute('aria-hidden')).toBe(false)

    anatomy.destroy()
    expect(value.hasAttribute('data-count')).toBe(false)
  })

  it('validates required parts before mutating the adopted root', () => {
    const root = document.createElement('div')
    root.className = 'root'
    root.innerHTML = '<span class="kept">kept</span>'
    const before = root.outerHTML

    const description = jsx('div', {
      class: 'root',
      adopt: 'root',
      children: [
        jsx('div', { class: 'generated' }),
        jsx('span', { class: 'missing', adopt: 'required' }),
      ],
    })

    expect(() => createAnatomy({ description, root })).toThrow(/required/)
    expect(root.outerHTML).toBe(before)
    expect(
      (root as unknown as Record<symbol, boolean>)[Symbol.for('faisceau.anatomy.enhanced')],
    ).toBeUndefined()
  })

  it('rejects a second enhancement and supports enhancing again after teardown', () => {
    const root = document.createElement('div')
    root.className = 'root'
    document.body.append(root)

    const description = jsx('div', {
      class: 'root',
      adopt: 'root',
      children: [jsx('div', { class: 'chrome' })],
    })

    const first = createAnatomy({ description, root })
    expect(() => createAnatomy({ description, root })).toThrow(/already enhanced/)
    first.destroy()

    const second = createAnatomy({ description, root })
    second.mount()
    expect(root.querySelector('.chrome')).not.toBeNull()
    second.destroy()
    expect(root.querySelector('.chrome')).toBeNull()
    second.destroy()
  })

  it('installs bindings against final elements and owns reactive text and visibility', () => {
    const root = document.createElement('div')
    root.className = 'root'
    document.body.append(root)

    const description = jsx('div', {
      class: 'root',
      adopt: 'root',
      children: [
        jsx('span', {
          class: 'value',
          ref: 'value',
          bind: (api: { label: string }) => ({ 'data-label': api.label }),
          text: (api: { label: string }) => api.label,
          hidden: (api: { label: string }) => api.label === 'hidden',
        }),
      ],
    })

    const { controller, api, bindings } = fakeController({ label: 'first' })
    const anatomy = createAnatomy<{ label: string }>({ description, root })
    anatomy.attach(controller)
    anatomy.mount()

    const value = anatomy.elements.value
    expect(value.textContent).toBe('first')
    expect(value.hidden).toBe(false)
    expect(bindings).toHaveLength(1)
    expect(bindings[0].element).toBe(value)
    expect(bindings[0].getter(api.peek())).toEqual({ 'data-label': 'first' })

    api.set({ label: 'second' })
    expect(value.textContent).toBe('second')

    api.set({ label: 'hidden' })
    expect(value.hidden).toBe(true)

    anatomy.destroy()
    expect(bindings[0].disposed).toBe(true)
    expect(() => anatomy.attach(controller)).toThrow(/destroyed/)
  })

  it('reconciles repeated parts by stable identity', () => {
    const root = document.createElement('div')
    root.className = 'root'
    document.body.append(root)

    const items = signal([{ id: 'a' }, { id: 'b' }])
    const description = jsx('div', {
      class: 'root',
      adopt: 'root',
      children: [
        jsx('ul', {
          class: 'list',
          ref: 'list',
          rows: {
            items: () => items.get(),
            key: (item: { id: string }) => item.id,
            create: (item: { id: string }) => jsx('li', { class: 'row', children: item.id }),
          },
        }),
      ],
    })

    const { controller } = fakeController<Record<string, never>>({})
    const anatomy = createAnatomy<Record<string, never>>({ description, root })
    anatomy.attach(controller)
    anatomy.mount()

    const list = anatomy.elements.list
    const retained = list.children[1] as HTMLElement
    expect(Array.from(list.children, (child) => child.textContent)).toEqual(['a', 'b'])

    items.set([{ id: 'b' }, { id: 'c' }])
    expect(Array.from(list.children, (child) => child.textContent)).toEqual(['b', 'c'])
    expect(list.children[0]).toBe(retained)

    anatomy.destroy()
  })
})
