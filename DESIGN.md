# faisceau-ui — ground-up design

> Status: proposal. Nothing in this document is derived from the current codebase; it is a clean-slate design.

## 1. Thesis

**faisceau-ui is a minimal DOM component library: zag's state machines, surfaced as real HTML elements, made reactive by faisceau signals, rendered by create-element.**

No virtual DOM. No renderer. No framework adapters. No component "engine".

A component is a plain function that returns a real `Element`:

```tsx
import { Select } from 'faisceau-ui'

const el = Select({ items: countries, onChange: console.log })
container.append(el)
```

`createElement` executes immediately — there is nothing to mount, hydrate, or commit. The library is "minimal" because almost all complexity is delegated:

| Concern | Delegated to |
|---|---|
| Behavior, a11y, keyboard, state | `@zag-js/*@2.0.0-next.4` (zag 2.0 beta, `next` dist-tag) |
| Signal-based reactivity | `faisceau` (alien-signals) via `@lilian1315/create-element/faisceau` |
| DOM creation, JSX, teardown | `@lilian1315/create-element` |
| Styling | nobody — headless, `data-*` attributes only |

Everything faisceau-ui itself adds should fit in **~150 lines of runtime code** plus per-component wiring.

## 2. Why the current dependency versions make this possible

- **zag 2.0-next is service-based and lazy.** `connect(service, normalize)` returns an API whose getters read service state *on access*. Wrapping that API in a faisceau `computed` gives fine-grained, per-property DOM updates with zero diffing: a `data-state` attribute updates only when the state it depends on changes.
- **zag ships `splitProps` per component.** The props/dOM-props split that every framework wrapper hand-rolls is already exported by each component package.
- **create-element has a dedicated `./faisceau` entrypoint** — a JSX runtime plus reactive prop binding built on faisceau — plus `dispose(node)` for lifecycle teardown and `/virtual/server` for SSR. One dependency covers browser, JSX, and server.

## 3. Package shape

A single package, no monorepo until there is a reason for one.

```
faisceau-ui/
  package.json          # deps: @zag-js/{core,types,select,dialog,drawer,...}, @lilian1315/create-element, faisceau
  src/
    core/
      define-component.ts   # the entire runtime
      normalize-props.ts    # plain-DOM PropTypes adapter for zag
      anatomy.ts            # spread api.<part>Props → element props
    select/
      index.ts              # Select(): Element
      select.tsx            # JSX template (anatomy-driven)
    dialog/
    drawer/
  tests/
  tsconfig.json          # jsx: react-jsx, jsxImportSource: @lilian1315/create-element/faisceau
```

Export strategy: tree-shakeable named exports per component (`import { Dialog } from 'faisceau-ui'`); each component pulls in only its own zag package. Deep imports (`faisceau-ui/select`) as escape hatch for maximal tree-shaking.

## 4. The runtime (all of it)

### 4.1 `defineComponent`

```ts
type ComponentDef<M> = {
  machine: () => M
  anatomy: Anatomy
  parts: Record<PartName, (api: Accessor<Api>) => Element>
}

function defineComponent(def) {
  return function Component(userProps) {
    const [machineProps, domProps] = splitProps(userProps)
    const scope = createScope()
    const service = def.machine().init({ props: machineProps, scope })
    const api = computed(() => connect(service, normalizeDomProps))
    const root = def.parts.root(api)
    // bind machine props reactively, wire teardown:
    bind(root, () => service.dispose())
    return root
  }
}
```

Key decisions:

- **One service per component instance**, created lazily on first call, disposed when the returned node is disposed via create-element's `dispose`.
- **`api` is a faisceau `computed`**, never a snapshot. Zag's lazy connect is the contract; we preserve it instead of eagerly reading state.
- **Props are reactive inputs.** User props that are faisceau signals are read through create-element's reactive prop binding; zag's bindable props see live values.

### 4.2 `normalize-props`

The only boilerplate left in the design: a DOM `NormalizeProps` adapter (identity mapping of zag's `PropTypes` to native element props — event handlers pass through, `data-*` and `aria-*` are already correct). ~40 lines. If the upstream suggestion in §6.1 lands, this file is deleted.

### 4.3 Anatomy-driven templates

Each component's template is a thin JSX file that only spreads API props and renders user content:

```tsx
export function SelectTemplate(api: () => SelectApi) {
  return (
    <div {...api().rootProps}>
      <label {...api().labelProps} />
      <button {...api().triggerProps} />
      <div {...api().positionerProps}>
        <ul {...api().listboxProps} />
      </div>
    </div>
  )
}
```

Parts that need projection (listbox items, dialog content) accept render functions — no slot machinery:

```tsx
Select({ items, renderItem: (item, state) => <li {...api().getItemProps({ item })} /> })
```

## 5. First components

**Select, Dialog, Drawer** — chosen because together they exercise every hard problem a DOM component library faces:

| Component | zag package | Stresses |
|---|---|---|
| `Select` | `@zag-js/select` | listbox projection, item state, keyboard nav, controlled vs. uncontrolled value, form association |
| `Dialog` | `@zag-js/dialog` | focus trap, modal dismissal, portals, SSR, animation events |
| `Drawer` | `@zag-js/dialog` (drawer variant) or `@zag-js/popover` positioning | positioning, edge-anchored layout |

Shared infrastructure extracted while building these, not before: portal handling (positioner → `document.body`), render-function part projection, controlled/uncontrolled value binding. Everything else waits until a second component needs it.

**Non-goals for v0:** theming, CSS, presets, animation recipes, form validation, config objects beyond zag's own props.

## 6. Requested upstream changes

Worth opening issues/PRs; each removes code from this library:

1. **zag — official plain-DOM `PropTypes` normalizer.** Ship something like `@zag-js/dom-props` exporting a `NormalizeProps` for native elements. Every non-React/Vue/Solid consumer writes the identical adapter; making it canonical removes our only duplicated boilerplate.
2. **zag — document the 2.0 `Service` lifecycle contract.** `init`/`start`/`dispose` semantics exist in the beta but aren't specified in types or docs. A specified contract is what lets faisceau-ui guarantee teardown of listeners when a node is disposed; right now we infer it from the beta source.
3. **zag — stable beta release channel.** `2.0.0-next.4` is published under the `next` dist-tag with `-next.N` versioning; a `2.0.0-beta.N` dist-tag would let consumers pin a beta channel without tracking pre-release suffixes by hand.
4. **create-element — teardown on external removal.** `dispose(node)` exists, but nothing runs when a user calls `node.remove()` themselves. A documented contract (or an opt-in hook) for disposers triggered on removal would let faisceau-ui auto-dispose zag services instead of requiring the `dispose()` call. A `bind(node, disposer)` variant that survives `.remove()` is enough.
5. **faisceau — reactive view over a getter object.** A helper that wraps an API object so each property read becomes its own `computed` (a "reactive proxy of an accessor object"). That is exactly the pattern of every zag + signals integration; it belongs in the signal layer where it can be tested once, not re-implemented per UI library.

## 7. Testing strategy

- **Runtime tests against real DOM** (happy-dom/jsdom) — no mocking of createElement; the library's whole value is that it produces real elements.
- **Behavior tests** driven by zag's own test descriptions where possible: keyboard walkthroughs (typeahead select, focus trap, escape-to-close), dismissal semantics, controlled-value updates.
- **Reactivity tests**: assert that a signal change updates exactly the expected attribute/node (fine-grained, not re-render diff).
- **SSR smoke test** through `create-element/faisceau/virtual/server`.

## 8. Definition of done (v0.1)

- [ ] `defineComponent` runtime ≤ 150 LOC including normalize-props
- [ ] `Select`, `Dialog`, `Drawer` pass behavior + reactivity tests
- [ ] Each component imports only its own zag packages (verified by bundle analysis)
- [ ] SSR smoke test green via create-element's virtual server entrypoint
- [ ] `dispose()` on any component root cleans up its zag service (asserted via a disposed-flag in tests)
- [ ] Upstream issues §6.1–6.5 opened or linked here
