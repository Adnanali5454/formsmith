import type { CSSProperties } from "react"

const HEX = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i

/**
 * Turn a form's saved colours (builder > Design) into CSS variable overrides for the public page.
 * Only plain hex colours are accepted, so a stored value can never inject other CSS.
 */
export function formThemeStyle(theme: { primaryColor?: string; buttonColor?: string; buttonTextColor?: string } | null | undefined): CSSProperties {
  const style: Record<string, string> = {}
  if (theme?.primaryColor && HEX.test(theme.primaryColor)) {
    style["--gold"] = theme.primaryColor
    style["--goldtext"] = theme.primaryColor
  }
  if (theme?.buttonColor && HEX.test(theme.buttonColor)) style["--btn"] = theme.buttonColor
  if (theme?.buttonTextColor && HEX.test(theme.buttonTextColor)) style["--btn-ink"] = theme.buttonTextColor
  return style as CSSProperties
}
