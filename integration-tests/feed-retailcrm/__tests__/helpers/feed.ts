import fs from "fs"
import path from "path"

import { CURRENCY, PRODUCT_URL_TEMPLATE } from "./catalog"

type Api = any

/** The registration whose feeds are created through `/admin/feeds`. */
export const PROVIDER_ID = "fd_retailcrm-feed_default"
/** The registration that takes its settings from the integration below. */
export const LINKED_PROVIDER_ID = "fd_retailcrm-feed_linked"
export const INTEGRATION_ID = "int_retailcrm-feed_linked"

export const feedSettings = (salesChannelId: string) => ({
  shop_name: "Test shop",
  company: "Test company",
  sales_channel_id: salesChannelId,
  currency_code: CURRENCY,
  product_url_template: PRODUCT_URL_TEMPLATE,
  weight_unit: "g" as const,
  dimension_unit: "cm" as const,
})

export const createFeed = async (
  api: Api,
  headers: Record<string, string>,
  body: Record<string, unknown>
) => {
  const res = await api.post(
    "/admin/feeds",
    { provider_id: PROVIDER_ID, ...body },
    { headers }
  )
  expect(res.status).toBe(200)
  return res.data.feed as Record<string, any>
}

export const launchFeed = (
  api: Api,
  headers: Record<string, string>,
  id: string
) =>
  api.post(
    `/admin/feeds/${id}/launch`,
    {},
    { headers, validateStatus: () => true }
  )

/** Downloads the feed through the public route, as RetailCRM does. */
export const downloadFeed = (api: Api, id: string, fileName: string) =>
  api.get(`/feeds/${id}/${fileName}.xml`, {
    responseType: "text",
    transformResponse: (data: string) => data,
    validateStatus: () => true,
  })

/** Where the local File provider keeps a file (`upload_dir: "static"`). */
export const uploadPath = (fileKey: string) =>
  path.resolve(process.cwd(), "static", fileKey)

export const fileExists = (fileKey: string) => fs.existsSync(uploadPath(fileKey))

/** Removes the files the specs generated. Specs run in band, so none is in use. */
export const removeUploads = () =>
  fs.rmSync(path.resolve(process.cwd(), "static"), {
    recursive: true,
    force: true,
  })
