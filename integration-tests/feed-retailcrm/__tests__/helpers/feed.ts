import fs from "fs"
import path from "path"

import { CURRENCY, PRODUCT_URL_TEMPLATE } from "./catalog"

type Api = any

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
  const res = await api.post("/admin/retailcrm-feeds", body, { headers })
  expect(res.status).toBe(200)
  return res.data.retailcrm_feed as Record<string, any>
}

export const launchFeed = (
  api: Api,
  headers: Record<string, string>,
  id: string
) => api.post(
    `/admin/retailcrm-feeds/${id}/launch`,
    {},
    { headers, validateStatus: () => true }
  )

/** Downloads the feed through the public route, as RetailCRM does. */
export const downloadFeed = (api: Api, id: string, fileName: string) =>
  api.get(`/retailcrm-feeds/${id}/${fileName}.xml`, {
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
