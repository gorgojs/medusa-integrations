"use client"

import { CLOUDPAYMENTS_SCRIPT_URL } from "@lib/util/cloudpayments"
import Script from "next/script"
import { createContext, useContext, useState } from "react"

const CloudPaymentsContext = createContext(false)

/** True once the widget script has loaded and `window.cp` can open it. */
export const useCloudPaymentsWidgetReady = () => useContext(CloudPaymentsContext)

const CloudPaymentsWrapper = ({ children }: { children: React.ReactNode }) => {
  const [widgetReady, setWidgetReady] = useState(
    () => typeof window !== "undefined" && !!window.cp
  )

  return (
    <CloudPaymentsContext.Provider value={widgetReady}>
      <Script
        src={CLOUDPAYMENTS_SCRIPT_URL}
        strategy="afterInteractive"
        onReady={() => setWidgetReady(true)}
      />
      {children}
    </CloudPaymentsContext.Provider>
  )
}

export default CloudPaymentsWrapper
