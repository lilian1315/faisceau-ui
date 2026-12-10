import { expectTypeOf, it } from 'vite-plus/test'
import { createAnatomy, jsx, type AnatomyNode } from './index.ts'
import type { AnatomyTools } from './description.ts'

it('types deferred bindings against the connected api', () => {
  const description = jsx('div', {
    class: 'root',
    adopt: 'root',
    bind: (api: { open: boolean }) => ({ 'data-state': api.open ? 'open' : 'closed' }),
    children: [
      jsx('span', {
        class: 'value',
        text: (api: { open: boolean }) => (api.open ? 'Open' : 'Closed'),
        hidden: (api: { open: boolean }) => !api.open,
      }),
    ],
  })

  expectTypeOf(description).toMatchTypeOf<AnatomyNode<{ open: boolean }>>()
  expectTypeOf(
    jsx('span', { class: 'x', adopt: 'optional', generate: false }),
  ).toMatchTypeOf<AnatomyNode>()
})

it('accepts typed setup hooks and assembly options', () => {
  const description = jsx('div', {
    class: 'root',
    adopt: 'root',
    setup: (element: HTMLElement, tools: AnatomyTools<{ open: boolean }>) => {
      element.dataset.open = String(tools.api.peek().open)
      return () => element.removeAttribute('data-open')
    },
    rows: {
      items: () => [{ value: 'fr' }],
      key: (item: { value: string }) => item.value,
      create: (item: { value: string }) => jsx('li', { class: 'item', children: item.value }),
    },
  })

  const root = document.createElement('div')
  root.className = 'root'
  const anatomy = createAnatomy<{ open: boolean }>({ description, root })
  expectTypeOf(anatomy.root).toEqualTypeOf<HTMLElement>()
  expectTypeOf(anatomy.elements).toEqualTypeOf<Readonly<Record<string, HTMLElement>>>()
  anatomy.destroy()
})
