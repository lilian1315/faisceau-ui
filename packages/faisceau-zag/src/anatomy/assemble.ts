import { effect, untracked } from 'faisceau'
import type { ZagMachineController } from '../index.ts'
import {
  isAnatomyElement,
  type AnatomyElement,
  type AnatomyLeafNode,
  type AnatomyNode,
  type AnatomyRows,
  type AnatomyTools,
} from './description.ts'
import { createDisposer, discardCleanup, type Disposer } from './disposer.ts'

const ENHANCED = Symbol.for('faisceau.anatomy.enhanced')

export interface AnatomyOptions<TApi> {
  /** Inert description produced by the anatomy JSX runtime. */
  description: AnatomyNode<TApi>
  /** Existing root to enhance. Omit to build an owned tree. */
  root?: HTMLElement
  document?: Document
}

export interface AnatomyInstance<TApi> {
  readonly root: HTMLElement
  /** Final elements registered through `ref` metadata; omitted parts are absent. */
  readonly elements: Readonly<Record<string, HTMLElement>>
  /** Install bindings, reactive declarations, repeated parts and setups from a controller. */
  attach(controller: ZagMachineController<any, TApi, any>): void
  /** Insert generated structure into adopted parents. */
  mount(): void
  /** Release owned effects, remove generated nodes and restore adopted presentation. */
  destroy(): void
}

type ResolvedChild<TApi> =
  | { readonly kind: 'element'; readonly resolved: ResolvedElement<TApi> }
  | { readonly kind: 'text'; readonly node: Text }

interface ResolvedElement<TApi> {
  readonly description: AnatomyElement<TApi>
  readonly element: HTMLElement
  readonly adopted: boolean
  children: ResolvedChild<TApi>[]
}

interface PendingInsertion {
  readonly parent: HTMLElement
  readonly node: Node
  readonly anchor: Node | null
}

interface ResolutionMode {
  /** Repeated parts never adopt, register refs, or nest further repeated parts. */
  readonly adopt: boolean
  readonly label: string
}

function fail(message: string): never {
  throw new Error(`[Faisceau anatomy] ${message}`)
}

function flattenNodes<TApi>(nodes: readonly AnatomyNode<TApi>[]): AnatomyLeafNode<TApi>[] {
  const leaves: AnatomyLeafNode<TApi>[] = []

  for (const node of nodes) {
    if (node.kind === 'fragment') leaves.push(...flattenNodes(node.children))
    else leaves.push(node)
  }

  return leaves
}

function classesOf(description: AnatomyElement): readonly string[] {
  return description.className === null ? [] : description.className.split(/\s+/).filter(Boolean)
}

function describePart(description: AnatomyElement): string {
  return description.className === null
    ? `<${description.tag}>`
    : `<${description.tag}.${description.className}>`
}

function shouldGenerate(description: AnatomyElement): boolean {
  return description.generate !== false
}

/**
 * Restores the caller's attributes without removing values that enhancement left untouched.
 * Re-adding an unchanged `multiple` attribute would otherwise collapse a live multi-select.
 */
function snapshotAttributes(element: Element): () => void {
  const captured = new Map(
    Array.from(element.attributes, ({ name, value }) => [name, value] as const),
  )

  return () => {
    for (const attribute of Array.from(element.attributes)) {
      if (!captured.has(attribute.name)) element.removeAttribute(attribute.name)
    }

    for (const [name, value] of captured) {
      if (element.getAttribute(name) !== value) element.setAttribute(name, value)
    }
  }
}

function snapshotChildren(element: Element): () => void {
  const nodes = Array.from(element.childNodes)
  return () => element.replaceChildren(...nodes)
}

function applyStaticAttributes(
  element: HTMLElement,
  description: AnatomyElement,
  ownerDocument: Document,
): void {
  for (const className of classesOf(description)) element.classList.add(className)

  for (const [name, value] of Object.entries(description.attributes)) {
    if (value === null || value === undefined || value === false) continue
    element.setAttribute(name, value === true ? '' : String(value))
  }

  if (description.buildText !== null) {
    element.append(ownerDocument.createTextNode(description.buildText))
  }
}

function createElement(description: AnatomyElement, ownerDocument: Document): HTMLElement {
  const element = ownerDocument.createElement(description.tag) as HTMLElement
  applyStaticAttributes(element, description, ownerDocument)
  return element
}

function writeText(element: HTMLElement, value: string | number | null | undefined): void {
  if (value === null || value === undefined) {
    element.replaceChildren()
    return
  }

  element.textContent = String(value)
}

function writeAttributes(
  element: HTMLElement,
  applied: Set<string>,
  next: Readonly<Record<string, string | number | boolean | null | undefined>> | null | undefined,
): void {
  const attributes = next ?? {}

  for (const name of Array.from(applied)) {
    if (name in attributes) continue
    element.removeAttribute(name)
    applied.delete(name)
  }

  for (const [name, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) {
      if (!applied.has(name)) continue
      element.removeAttribute(name)
      applied.delete(name)
      continue
    }

    element.setAttribute(name, value === true ? '' : String(value))
    applied.add(name)
  }
}

function assertTag(element: HTMLElement, description: AnatomyElement): void {
  if (element.localName !== description.tag) {
    fail(
      `Expected <${description.tag}> for ${describePart(description)}, found <${element.localName}>.`,
    )
  }
}

function directChildren(parent: HTMLElement, selector: string): HTMLElement[] {
  return Array.from(parent.children).filter((child) => child.matches(selector)) as HTMLElement[]
}

export function createAnatomy<TApi>(options: AnatomyOptions<TApi>): AnatomyInstance<TApi> {
  const rootNodes = flattenNodes([options.description])
  if (rootNodes.length !== 1 || !isAnatomyElement(rootNodes[0])) {
    fail('The anatomy description must resolve to exactly one root element.')
  }

  const rootDescription = rootNodes[0] as AnatomyElement<TApi>
  if (rootDescription.adopt !== 'root') {
    fail('The anatomy root part must declare adopt="root".')
  }

  const suppliedRoot = options.root
  const ownerDocument = options.document ?? suppliedRoot?.ownerDocument ?? document
  const restores: (() => void)[] = []
  const generated: HTMLElement[] = []
  const pending: PendingInsertion[] = []
  const disposers = createDisposer()
  const elements: Record<string, HTMLElement> = {}

  let claimedRoot: HTMLElement | null = null
  let resolvedRoot!: ResolvedElement<TApi>
  let mounted = false
  let attached = false
  let destroyed = false

  function registerRef(description: AnatomyElement, element: HTMLElement): void {
    if (description.ref === null) return
    if (elements[description.ref]) fail(`Duplicate anatomy ref "${description.ref}".`)
    elements[description.ref] = element
  }

  function claimRoot(description: AnatomyElement): HTMLElement {
    if (!suppliedRoot) {
      const created = createElement(description, ownerDocument)
      generated.push(created)
      claimedRoot = created
      return created
    }

    assertTag(suppliedRoot, description)
    for (const className of classesOf(description)) {
      if (!suppliedRoot.classList.contains(className)) {
        fail(`The supplied root must carry .${className}.`)
      }
    }
    if ((suppliedRoot as unknown as Record<symbol, boolean>)[ENHANCED] === true) {
      fail('This element is already enhanced; destroy the previous controller first.')
    }

    restores.push(snapshotAttributes(suppliedRoot))
    ;(suppliedRoot as unknown as Record<symbol, boolean>)[ENHANCED] = true
    claimedRoot = suppliedRoot
    return suppliedRoot
  }

  function adoptionCandidates(
    parent: ResolvedElement<TApi>,
    description: AnatomyElement,
  ): HTMLElement[] {
    const classes = classesOf(description)

    for (const className of classes) {
      const owned = directChildren(parent.element, `.${CSS.escape(className)}`)
      if (owned.length > 0) return owned
    }

    if (description.match !== null) return directChildren(parent.element, description.match)

    if (classes.length === 0) {
      fail(`${describePart(description)} is adopted but declares no class or match selector.`)
    }

    return []
  }

  function missingPartMessage(parent: ResolvedElement<TApi>, description: AnatomyElement): string {
    const classes = classesOf(description)
    const expected =
      classes.length > 0
        ? `.${classes[0]}${description.match === null ? '' : ` or "${description.match}"`}`
        : `"${description.match}"`

    return `${describePart(description)} is required in enhance mode but is missing from ${describePart(parent.description)}. Expected a direct child matching ${expected}.`
  }

  function guardDuplicate(parent: ResolvedElement<TApi>, description: AnatomyElement): void {
    for (const className of classesOf(description)) {
      const existing = Array.from(parent.element.children).find((child) =>
        child.classList.contains(className),
      )
      if (existing) {
        fail(
          `${describePart(parent.description)} already contains .${className}; destroy the previous enhancement before enhancing again.`,
        )
      }
    }
  }

  function resolveChildren(
    description: AnatomyElement<TApi>,
    resolved: ResolvedElement<TApi>,
    adopted: boolean,
    mode: ResolutionMode,
  ): ResolvedChild<TApi>[] {
    const childNodes: Node[] = []
    const children: ResolvedChild<TApi>[] = []

    for (const node of flattenNodes(description.children)) {
      if (node.kind === 'text') {
        const text = ownerDocument.createTextNode(node.value)
        childNodes.push(text)
        children.push({ kind: 'text', node: text })
        continue
      }

      const child = resolveElement(node, resolved, mode)
      if (child === null) continue

      childNodes.push(child.element)
      children.push({ kind: 'element', resolved: child })
    }

    if (!adopted) {
      for (const node of childNodes) resolved.element.append(node)
      return children
    }

    const anchors: (Node | null)[] = new Array(childNodes.length)
    let anchor: Node | null = null

    for (let index = childNodes.length - 1; index >= 0; index -= 1) {
      anchors[index] = anchor
      const child = children[index]
      if (child.kind === 'element' && child.resolved.adopted) anchor = child.resolved.element
    }

    for (const [index, node] of childNodes.entries()) {
      const child = children[index]
      if (child.kind === 'element' && child.resolved.adopted) continue
      pending.push({ parent: resolved.element, node, anchor: anchors[index] })
    }

    return children
  }

  function resolveElement(
    description: AnatomyElement<TApi>,
    parent: ResolvedElement<TApi> | null,
    mode: ResolutionMode,
  ): ResolvedElement<TApi> | null {
    const enhanced = suppliedRoot !== undefined
    const isRoot = description.adopt === 'root'
    const optional = description.adopt === 'optional'
    const required = description.adopt === 'required'

    if (!mode.adopt) {
      if (isRoot || optional || required) fail(`${mode.label} cannot adopt existing markup.`)
      if (description.ref !== null) {
        fail(`${mode.label} cannot register the ref "${description.ref}".`)
      }
      if (description.rows !== null) fail(`${mode.label} cannot declare nested repeated parts.`)
    }

    let element: HTMLElement | null = null
    let adopted = false

    if (isRoot) {
      if (parent !== null) fail('Only the anatomy root part may declare adopt="root".')
      element = claimRoot(description)
      adopted = suppliedRoot !== undefined
    } else if (mode.adopt && (optional || required) && enhanced && parent?.adopted === true) {
      const candidates = adoptionCandidates(parent, description)

      if (candidates.length > 1) {
        fail(
          `${describePart(description)} must appear once in ${describePart(parent.description)}; found ${candidates.length}.`,
        )
      }

      if (candidates.length === 1) {
        element = candidates[0]
        assertTag(element, description)
        restores.push(snapshotAttributes(element))
        if (description.text !== null) restores.push(snapshotChildren(element))
        adopted = true
      } else if (required) {
        fail(missingPartMessage(parent, description))
      }
    } else if (required && enhanced) {
      fail(
        `${describePart(description)} must be declared as a direct child of an adopted part, not of generated markup.`,
      )
    }

    if (element === null && !shouldGenerate(description)) return null

    if (element === null) {
      if (parent !== null && parent.adopted && mode.adopt) guardDuplicate(parent, description)
      element = createElement(description, ownerDocument)
      if (mode.adopt && (parent === null || parent.adopted)) generated.push(element)
    }

    if (adopted) {
      for (const className of classesOf(description)) element.classList.add(className)
    }

    if (mode.adopt) registerRef(description, element)

    const resolved: ResolvedElement<TApi> = {
      description,
      element,
      adopted,
      children: [],
    }
    resolved.children = resolveChildren(description, resolved, adopted, mode)
    return resolved
  }

  function attachRows(
    list: HTMLElement,
    rows: AnatomyRows<TApi>,
    tools: AnatomyTools<TApi>,
  ): Disposer {
    interface RowEntry {
      element: HTMLElement
      item: unknown
      dispose: () => void
    }

    const entries = new Map<string, RowEntry>()
    const rowMode: ResolutionMode = { adopt: false, label: 'A repeated part' }

    function attachRow(resolved: ResolvedElement<TApi>, element: HTMLElement): () => void {
      const rowDisposers = createDisposer()
      attachResolved({ ...resolved, element }, tools, rowDisposers)
      return () => rowDisposers.run()
    }

    const disposer = createDisposer()
    disposer.add(
      effect(() => {
        const items = rows.items()

        untracked(() => {
          const seen = new Set<string>()
          const ordered: HTMLElement[] = []

          for (const [index, item] of items.entries()) {
            const key = rows.key(item)
            if (seen.has(key)) fail(`Duplicate anatomy row key "${key}".`)
            seen.add(key)

            const existing = entries.get(key)
            if (existing && Object.is(existing.item, item)) {
              ordered.push(existing.element)
              continue
            }

            const description = rows.create(item, index)
            if (!isAnatomyElement(description)) fail('A repeated part must describe one element.')
            const resolved = resolveElement(description, null, rowMode)
            if (resolved === null) fail('A repeated part must describe one element.')

            let element = resolved.element

            if (existing) {
              existing.dispose()
              element = existing.element
              const classes = resolved.description.className
              if (classes === null) element.removeAttribute('class')
              else element.setAttribute('class', classes)
              for (const [name, value] of Object.entries(resolved.description.attributes)) {
                if (value === null || value === undefined || value === false) {
                  element.removeAttribute(name)
                  continue
                }
                element.setAttribute(name, value === true ? '' : String(value))
              }
              element.replaceChildren(...resolved.element.childNodes)
              entries.set(key, { element, item, dispose: attachRow(resolved, element) })
            } else {
              entries.set(key, { element, item, dispose: attachRow(resolved, element) })
            }

            ordered.push(element)
          }

          for (const [key, entry] of entries) {
            if (seen.has(key)) continue
            entry.dispose()
            entry.element.remove()
            entries.delete(key)
          }

          list.replaceChildren(...ordered)
        })
      }),
    )
    disposer.add(() => {
      for (const entry of entries.values()) entry.dispose()
      entries.clear()
      list.replaceChildren()
    })

    return disposer
  }

  function attachResolved(
    target: ResolvedElement<TApi>,
    tools: AnatomyTools<TApi>,
    disposer: Disposer,
  ): void {
    const { description, element } = target

    if (description.bind !== null) {
      const bind = description.bind
      disposer.add(tools.bind(element, bind))
    }

    if (description.text !== null) {
      const read = description.text
      disposer.add(effect(() => writeText(element, read(tools.api.get()))))
    }

    if (description.hidden !== null) {
      const read = description.hidden
      disposer.add(
        effect(() => {
          element.hidden = read(tools.api.get())
        }),
      )
    }

    if (description.attrs !== null) {
      const read = description.attrs
      const applied = new Set<string>()
      disposer.add(effect(() => writeAttributes(element, applied, read(tools.api.get()))))
    }

    if (description.setup !== null) {
      disposer.add(description.setup(element, tools))
    }

    if (description.rows !== null) {
      const rows = attachRows(element, description.rows, tools)
      disposer.add(() => rows.run())
    }

    for (const child of target.children) {
      if (child.kind === 'element') attachResolved(child.resolved, tools, disposer)
    }
  }

  function mount(): void {
    if (destroyed || mounted) return
    mounted = true

    for (const insertion of pending.splice(0)) {
      insertion.parent.insertBefore(insertion.node, insertion.anchor)
    }
  }

  function destroy(): void {
    if (destroyed) return
    destroyed = true

    disposers.add(() => {
      pending.length = 0
    })
    disposers.add(() => {
      for (const element of generated.splice(0)) element.remove()
    })
    disposers.add(() => {
      for (const restore of restores.splice(0).reverse()) restore()
    })
    disposers.add(() => {
      const root = claimedRoot
      claimedRoot = null
      if (root !== null) delete (root as unknown as Record<symbol, boolean>)[ENHANCED]
    })
    disposers.run()
  }

  function attach(controller: ZagMachineController<any, TApi, any>): void {
    if (destroyed) fail('Cannot attach bindings to a destroyed anatomy.')
    if (attached) fail('Anatomy bindings are already attached.')
    attached = true

    const tools: AnatomyTools<TApi> = {
      api: controller.api,
      bind: (element, getter) => controller.bind(element, getter),
    }

    attachResolved(resolvedRoot, tools, disposers)
  }

  try {
    const resolved = resolveElement(rootDescription, null, {
      adopt: true,
      label: 'The anatomy root',
    })
    if (resolved === null) fail('The anatomy root part cannot be omitted.')
    resolvedRoot = resolved
  } catch (error) {
    discardCleanup(destroy)
    throw error
  }

  return {
    root: resolvedRoot.element,
    elements,
    attach,
    mount,
    destroy,
  }
}
