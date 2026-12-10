/** @jsxImportSource faisceau-zag/anatomy */
import { effect } from 'faisceau'
import type { ZagDomProps } from 'faisceau-zag'
import type { AnatomyElement, AnatomySetup } from 'faisceau-zag/anatomy'
import type { FuiItem } from '../shared/items.ts'
import type { SelectApi } from './types.ts'

export const SELECT_CLASS = 'fui-select'
export const SELECT_LABEL_CLASS = 'fui-field-label'
export const SELECT_NATIVE_CLASS = 'fui-select-native-select'

export type SelectTriggerName = Record<string, string> | undefined

export interface SelectAnatomyContext {
  readonly label: string | null | undefined
  readonly generateLabel: boolean
  readonly hasLabel: boolean
  readonly naming: SelectTriggerName
  readonly placeholder: string
  readonly clearable: boolean
  readonly items: () => readonly FuiItem[]
  readonly itemKey: (item: FuiItem) => string
  readonly setupNativeSelect: AnatomySetup<SelectApi>
}

/**
 * The native control owns submission, so Zag's hidden-select props are spread on it — except the
 * selection, which the native bridge writes by option identity, and except a label reference the
 * anatomy does not render.
 */
export function hiddenSelectProps(
  api: SelectApi,
  hasLabel: boolean,
  naming: SelectTriggerName,
): ZagDomProps {
  const { defaultValue: _defaultValue, ...attributes } = api.getHiddenSelectProps()
  const { value: _value, ...rest } = attributes as typeof attributes & { value?: unknown }

  if (hasLabel) return rest

  const { 'aria-labelledby': _labelledBy, ...unnamed } = rest
  return naming === undefined ? unnamed : { ...unnamed, ...naming }
}

function NativeSelect(props: {
  hasLabel: boolean
  naming: SelectTriggerName
  setup: AnatomySetup<SelectApi>
}) {
  return (
    <select
      class={SELECT_NATIVE_CLASS}
      adopt="required"
      match="select"
      ref="nativeSelect"
      bind={(api: SelectApi) => hiddenSelectProps(api, props.hasLabel, props.naming)}
      setup={props.setup}
    />
  )
}

export function selectAnatomy(context: SelectAnatomyContext): AnatomyElement<SelectApi> {
  return (
    <div class={SELECT_CLASS} adopt="root">
      <label
        class={SELECT_LABEL_CLASS}
        adopt="optional"
        generate={context.generateLabel}
        match="label"
        ref="label"
        buildText={context.label ?? undefined}
        bind={(api: SelectApi) => api.getLabelProps()}
      />

      <div class="fui-select-control" bind={(api: SelectApi) => api.getControlProps()}>
        <button
          class="fui-select-trigger"
          type="button"
          ref="trigger"
          bind={(api: SelectApi) => {
            const triggerProps = api.getTriggerProps()
            if (context.hasLabel) return triggerProps

            const {
              'aria-labelledby': _labelledBy,
              'aria-label': _ariaLabel,
              ...unnamed
            } = triggerProps
            return context.naming === undefined ? unnamed : { ...unnamed, ...context.naming }
          }}
        >
          <span
            class="fui-select-value"
            ref="value"
            bind={(api: SelectApi) => api.getValueTextProps()}
            text={(api: SelectApi) =>
              api.hasSelectedItems ? api.valueAsString : context.placeholder
            }
            attrs={(api: SelectApi) => ({ 'data-placeholder-shown': !api.hasSelectedItems })}
          />
        </button>

        {context.clearable ? (
          <button
            class="fui-select-clear-trigger"
            type="button"
            ref="clearTrigger"
            bind={(api: SelectApi) => api.getClearTriggerProps()}
            hidden={(api: SelectApi) => !api.hasSelectedItems}
          />
        ) : null}

        <span class="fui-select-indicator" bind={(api: SelectApi) => api.getIndicatorProps()} />
      </div>

      <div
        class="fui-select-positioner"
        bind={(api: SelectApi) => api.getPositionerProps()}
        setup={(element, tools) =>
          effect(() => {
            if (tools.api.get().open) return
            element.style.removeProperty('--x')
            element.style.removeProperty('--y')
          })
        }
      >
        <div class="fui-select-content" bind={(api: SelectApi) => api.getContentProps()}>
          <ul
            class="fui-select-list"
            ref="list"
            bind={(api: SelectApi) => api.getListProps()}
            rows={{
              items: context.items,
              key: context.itemKey,
              create: (item: FuiItem) => (
                <li class="fui-select-item" bind={(api: SelectApi) => api.getItemProps({ item })}>
                  <span
                    class="fui-select-item-text"
                    buildText={item.label}
                    bind={(api: SelectApi) => api.getItemTextProps({ item })}
                  />
                </li>
              ),
            }}
          />
        </div>
      </div>

      <NativeSelect
        hasLabel={context.hasLabel}
        naming={context.naming}
        setup={context.setupNativeSelect}
      />
    </div>
  ) as AnatomyElement<SelectApi>
}
