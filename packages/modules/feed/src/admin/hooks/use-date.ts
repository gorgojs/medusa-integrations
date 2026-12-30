import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import { dateFormat } from "../lib/format-date"

export const useDate = () => {
  const { i18n } = useTranslation("gorgo")
  return useMemo(() => dateFormat(i18n.language), [i18n.language])
}
