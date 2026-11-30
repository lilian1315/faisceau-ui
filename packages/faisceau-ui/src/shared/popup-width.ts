/** Keep popup sizing tied to the whole control, including clear/trigger buttons. */
export function trackPopupWidth(control: HTMLElement, positioner: HTMLElement): () => void {
  const update = (entries: ResizeObserverEntry[] = []) => {
    const width = entries[0]?.borderBoxSize[0]?.inlineSize ?? getComputedStyle(control).width
    positioner.style.setProperty(
      '--fui-control-width',
      typeof width === 'number' ? `${width}px` : width,
    )
  }
  update()
  const observer = new ResizeObserver(update)
  observer.observe(control, { box: 'border-box' })
  return () => {
    observer.disconnect()
    positioner.style.removeProperty('--fui-control-width')
  }
}
