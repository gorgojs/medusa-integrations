import * as path from "path"
import { IDS_LIMIT } from "./journal-events"
import type { OnecLog } from "./exchange-run"

/** What the import workflow returns to the exchange. */
export type CatalogImportResult = { created: number; updated: number; skipped: number }

/** What the offers workflow returns to the exchange. */
export type OffersImportResult = {
  counts: {
    created: number
    updated: number
    products: number
    skipped: number
    skippedProductIds: string[]
  }
}

export type CatalogImportRunners = {
  import: (files: string[]) => Promise<CatalogImportResult>
  offers: (files: string[]) => Promise<OffersImportResult>
}

/**
 * The CommerceML files of a session directory: `import*.xml` (the catalog) and `offers*.xml`
 * (prices and stock), the CommerceML 2.08+ names like `import0_1.xml` included.
 */
const isImportFile = (f: string) => f.startsWith("import") && f.endsWith(".xml")
const isOffersFile = (f: string) => f.startsWith("offers") && f.endsWith(".xml")

export function classifyExchangeFiles(dir: string, files: string[]) {
  return {
    importFiles: files.filter(isImportFile).map((f) => path.join(dir, f)),
    offerFiles: files.filter(isOffersFile).map((f) => path.join(dir, f)),
  }
}

/**
 * The workflow a `mode=import` call asks for by its `filename`: 1C sends one call per file, so
 * `import*.xml` runs only the catalog and `offers*.xml` only the offers. Without a `filename`, or
 * with another one (a zip, one call for everything), both run.
 */
export function workflowForFilename(filename?: string): "import" | "offers" | undefined {
  if (!filename) return undefined
  // The upload stores the file at `path.join(sessionDir, filename)`: compare by its basename.
  const name = path.basename(path.join("/", filename))
  if (isImportFile(name)) return "import"
  if (isOffersFile(name)) return "offers"
  return undefined
}

/**
 * Runs the workflows for the files 1C sent: the catalog first, since it creates the products and
 * variants, then the offers, which set prices and stock on them. `state.workflow` names the
 * workflow running, for the journal when one fails. `only` limits the call to one of them.
 */
export async function importCatalogFiles(
  log: OnecLog,
  { importFiles, offerFiles }: { importFiles: string[]; offerFiles: string[] },
  runners: CatalogImportRunners,
  state: { workflow?: string } = {},
  only?: "import" | "offers"
): Promise<{ imported: boolean; offers: boolean }> {
  if (only === "offers") importFiles = []
  if (only === "import") offerFiles = []

  if (importFiles.length > 0) {
    log.info("Found import.xml. Running Import Workflow.")
    state.workflow = "onec-import-workflow"
    const result = await runners.import(importFiles)
    await log.event(
      "exchange.catalog.imported",
      { created: result.created, updated: result.updated, skipped: result.skipped },
      { message: `Catalog imported: ${result.created} created, ${result.updated} updated` }
    )
  }

  if (offerFiles.length > 0) {
    log.info("Found offers.xml. Running Offers Workflow.")
    state.workflow = "onec-offers-workflow"
    const { counts } = await runners.offers(offerFiles)
    if (counts.skipped > 0) {
      await log.event(
        "exchange.offers.skipped",
        {
          offers: counts.skipped,
          reason: "product_not_found",
          external_ids: counts.skippedProductIds.slice(0, IDS_LIMIT),
        },
        {
          level: "warn",
          message: `${counts.skipped} offers skipped: their products are not in Medusa (${counts.skippedProductIds.slice(0, 10).join(", ")})`,
        }
      )
    }
    await log.event(
      "exchange.offers.imported",
      {
        created: counts.created,
        updated: counts.updated,
        products: counts.products,
        skipped: counts.skipped,
      },
      { message: `Offers imported: ${counts.created} variants created, ${counts.updated} updated` }
    )
  }

  return { imported: importFiles.length > 0, offers: offerFiles.length > 0 }
}
