/** @jsxImportSource faisceau-zag/anatomy */
import { effect } from 'faisceau'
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
  readonly placeholder: string
  readonly clearable: boolean
  readonly items: () => readonly FuiItem[]
  readonly itemKey: (item: FuiItem) => string
  readonly hasLabel: () => boolean
  readonly triggerName: () => SelectTriggerName
  readonly setupNativeSelect: AnatomySetup<SelectApi>
}

function NativeSelect(props: {
  hasLabel: () => boolean
  naming: () => SelectTriggerName
  setup: AnatomySetup<SelectApi>
}) {
  return (
    <select
      class={SELECT_NATIVE_CLASS}
      adopt="required"
      match="select"
      ref="nativeSelect"
      bind={(api: SelectApi) => {
        const { defaultValue: _defaultValue, ...attributes } = api.getHiddenSelectProps()
        if (props.hasLabel()) return attributes

        const { 'aria-labelledby': _labelledBy, 'aria-label': _ariaLabel, ...unnamed } = attributes
        const naming = props.naming()
        return naming === undefined ? unnamed : { ...unnamed, ...naming }
      }}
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
            if (context.hasLabel()) return triggerProps

            const {
              'aria-labelledby': _labelledBy,
              'aria-label': _ariaLabel,
              ...unnamed
            } = triggerProps
            const naming = context.triggerName()
            return naming === undefined ? unnamed : { ...unnamed, ...naming }
          }}
        >
          <span
            class="fui-select-value"
            ref="value"
            bind={(api: SelectApi) => api.getValueTextProps()}
            text={(api: SelectApi) =>
              api.hasSelectedItems ? api.valueAsString : context.placeholder
            }
            setup={(element, tools) =>
              effect(() => {
                element.toggleAttribute('data-placeholder-shown', !tools.api.get().hasSelectedItems)
              })
            }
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
        naming={context.triggerName}
        setup={context.setupNativeSelect}
      />
    </div>
  ) as AnatomyElement<SelectApi>
}
