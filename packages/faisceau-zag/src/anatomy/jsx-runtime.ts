import type {
  AnatomyAttributes,
  AnatomyChildInput,
  AnatomyComponent,
  AnatomyElement,
  AnatomyFragmentNode,
  AnatomyNode,
  AnatomyProps,
} from './description.ts'

const METADATA = new Set([
  'children',
  'class',
  'adopt',
  'generate',
  'match',
  'ref',
  'bind',
  'text',
  'buildText',
  'hidden',
  'attrs',
  'setup',
  'rows',
  'key',
])

function normalizeChildren<TApi>(
  children: AnatomyChildInput<TApi> | undefined,
): AnatomyNode<TApi>[] {
  if (children === null || children === undefined || children === false) return []

  if (Array.isArray(children)) {
    return children.flatMap((child) => normalizeChildren(child))
  }

  if (typeof children === 'string' || typeof children === 'number') {
    return [{ kind: 'text', value: String(children) }]
  }

  return [children as AnatomyNode<TApi>]
}

/**
 * Describes one part without touching the DOM. Callbacks, metadata and children are preserved
 * until assembly; nothing is executed here.
 */
export function jsx<TApi>(
  type: string | AnatomyComponent<TApi>,
  props: AnatomyProps<TApi>,
  _key?: string,
): AnatomyNode<TApi> {
  if (typeof type === 'function') {
    const fragment: AnatomyFragmentNode<TApi> = {
      kind: 'fragment',
      children: normalizeChildren(type(props)),
    }
    return fragment
  }

  const attributes: Record<string, string | number | boolean> = {}

  for (const [name, value] of Object.entries(props)) {
    if (METADATA.has(name)) continue
    if (value === null || value === undefined || value === false) continue
    attributes[name] = value as string | number | boolean
  }

  const element: AnatomyElement<TApi> = {
    kind: 'element',
    tag: type,
    className: typeof props.class === 'string' ? props.class : null,
    attributes: attributes as AnatomyAttributes,
    adopt: props.adopt ?? null,
    generate: props.generate ?? null,
    match: props.match ?? null,
    ref: props.ref ?? null,
    bind: props.bind ?? null,
    text: props.text ?? null,
    buildText: props.buildText ?? null,
    hidden: props.hidden ?? null,
    attrs: props.attrs ?? null,
    setup: props.setup ?? null,
    rows: props.rows ?? null,
    children: normalizeChildren(props.children),
  }

  return element
}

export const jsxs = jsx
export const jsxDEV = jsx

export function Fragment<TApi>(props: AnatomyProps<TApi>): AnatomyNode<TApi> {
  return { kind: 'fragment', children: normalizeChildren(props.children) }
}

export namespace JSX {
  export type Element = AnatomyNode

  export interface ElementChildrenAttribute {
    children: {}
  }

  export interface IntrinsicElements {
    [tag: string]: AnatomyProps
  }
}
