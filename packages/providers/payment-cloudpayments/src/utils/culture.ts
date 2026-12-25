import { CLOUDPAYMENTS_CULTURES, CloudPaymentsCulture } from "../types/cloudpayments"

export const DEFAULT_CULTURE: CloudPaymentsCulture = "ru-RU"

const BY_LANGUAGE: Record<string, CloudPaymentsCulture> = {
  ru: "ru-RU",
  en: "en-US",
  kk: "kk-KZ",
}

/**
 * The widget language for what the storefront sent: `ru-RU`, `en-US` and `kk-KZ` as they are, a
 * bare `ru`, `en` or `kk` as the full code (D, "Локализация"). Anything else gives `undefined`.
 */
export function cultureFor(input: unknown): CloudPaymentsCulture | undefined {
  if (typeof input !== "string" || input.length > 10) {
    return undefined
  }
  const [language, region] = input.trim().replace("_", "-").split("-")
  if (!language) {
    return undefined
  }
  if (region) {
    const full = `${language.toLowerCase()}-${region.toUpperCase()}`
    if ((CLOUDPAYMENTS_CULTURES as readonly string[]).includes(full)) {
      return full as CloudPaymentsCulture
    }
    return undefined
  }
  return BY_LANGUAGE[language.toLowerCase()]
}

/** The payment description: `Корзина <id>` in Russian and Kazakh, `Cart <id>` in English. */
export function descriptionFor(culture: CloudPaymentsCulture, cartId: string): string {
  return culture === "en-US" ? `Cart ${cartId}` : `Корзина ${cartId}`
}
