import type { ZagConnected, ZagDomProps } from '../index.ts'

/** A typed Zag props getter stored on a described part until assembly. */
export type AnatomyBinding<TApi> = (api: TApi) => ZagDomProps | null | undefined

/** Reactive text owned by a described part. */
export type AnatomyText<TApi> = (api: TApi) => string | number | null | undefined

/** Reactive visibility owned by a described part. */
export type AnatomyVisibility<TApi> = (api: TApi) => boolean

/** Reactive attributes owned by a described part; `false`, `null` and `undefined` remove them. */
export type AnatomyReactiveAttributes<TApi> = (
  api: TApi,
) => Readonly<Record<string, AnatomyAttributeValue>> | null | undefined

/** A static attribute value; `false`, `null` and `undefined` are omitted. */
export type AnatomyAttributeValue = string | number | boolean | null | undefined

export type AnatomyAttributes = Readonly<Record<string, AnatomyAttributeValue>>

/**
 * `root` adopts the supplied root. `required` requires the documented existing element during
 * enhancement and creates it otherwise. `optional` adopts it when present and falls back to
 * `generate`.
 */
export type AnatomyAdoption = 'root' | 'required' | 'optional'

/** Assembly helpers handed to a part's `setup` callback after the machine exists. */
export interface AnatomyTools<TApi> {
  readonly api: ZagConnected<TApi>
  bind(element: Element, getter: AnatomyBinding<TApi>): () => void
}

/** Deferred part initialization, run once bindings exist; returns an owned disposer. */
export type AnatomySetup<TApi> = (
  element: HTMLElement,
  tools: AnatomyTools<TApi>,
) => (() => void) | undefined

/** A repeated part reconciled by stable item identity. */
export interface AnatomyRows<TApi, TItem = any> {
  items(): readonly TItem[]
  key(item: TItem): string
  create(item: TItem, index: number): AnatomyNode<TApi>
}

export interface AnatomyElement<TApi = any> {
  readonly kind: 'element'
  readonly tag: string
  readonly className: string | null
  readonly attributes: AnatomyAttributes
  readonly adopt: AnatomyAdoption | null
  /** Fallback generation for an optional part with no matching existing element. */
  readonly generate: boolean | null
  /** Selector used to find the adopted element among the parent's direct children. */
  readonly match: string | null
  readonly ref: string | null
  readonly bind: AnatomyBinding<TApi> | null
  readonly text: AnatomyText<TApi> | null
  readonly buildText: string | null
  readonly hidden: AnatomyVisibility<TApi> | null
  readonly attrs: AnatomyReactiveAttributes<TApi> | null
  readonly setup: AnatomySetup<TApi> | null
  readonly rows: AnatomyRows<TApi> | null
  readonly children: readonly AnatomyNode<TApi>[]
}

export interface AnatomyTextNode {
  readonly kind: 'text'
  readonly value: string
}

export interface AnatomyFragmentNode<TApi = any> {
  readonly kind: 'fragment'
  readonly children: readonly AnatomyNode<TApi>[]
}

export type AnatomyNode<TApi = any> =
  | AnatomyElement<TApi>
  | AnatomyTextNode
  | AnatomyFragmentNode<TApi>

export type AnatomyLeafNode<TApi = any> = AnatomyElement<TApi> | AnatomyTextNode

export type AnatomyChild<TApi = any> = AnatomyNode<TApi> | null | undefined | false

/** Children accepted by JSX, including static text. */
export type AnatomyChildInput<TApi = any> =
  | AnatomyChild<TApi>
  | string
  | number
  | readonly (AnatomyChild<TApi> | string | number)[]

export type AnatomyComponent<TApi = any> = (
  props: AnatomyProps<TApi>,
) => AnatomyChild<TApi> | readonly AnatomyChild<TApi>[]

/**
 * JSX properties accepted by the anatomy runtime. Metadata stays in JavaScript; every other
 * property becomes a static DOM attribute.
 */
export interface AnatomyProps<TApi = any> {
  children?: AnatomyChildInput<TApi>
  class?: string
  adopt?: AnatomyAdoption
  generate?: boolean
  match?: string
  ref?: string
  bind?: AnatomyBinding<TApi>
  text?: AnatomyText<TApi>
  buildText?: string
  hidden?: AnatomyVisibility<TApi>
  attrs?: AnatomyReactiveAttributes<TApi>
  setup?: AnatomySetup<TApi>
  rows?: AnatomyRows<TApi>
  [attribute: string]: unknown
}

export function isAnatomyElement<TApi>(node: AnatomyNode<TApi>): node is AnatomyElement<TApi> {
  return node.kind === 'element'
}
