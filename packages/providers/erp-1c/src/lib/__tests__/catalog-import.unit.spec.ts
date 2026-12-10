import * as path from "path"
import { classifyExchangeFiles, importCatalogFiles, workflowForFilename } from "../catalog-import"

const DIR = "/uploads/sess_1"

function makeLog() {
  const calls: string[] = []
  const log = {
    info: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
    event: jest.fn(async (name: string) => {
      calls.push(name)
    }),
  } as any
  return { log, calls }
}

function makeRunners(order: string[]) {
  return {
    import: jest.fn(async (files: string[]) => {
      order.push("import")
      return { created: 2, updated: 0, skipped: 0 }
    }),
    offers: jest.fn(async (files: string[]) => {
      order.push("offers")
      return { counts: { created: 0, updated: 3, products: 2, skipped: 0, skippedProductIds: [] } }
    }),
  }
}

describe("1C catalog import dispatch", () => {
  it("runs import.xml and then offers.xml when both arrive in one exchange", async () => {
    const order: string[] = []
    const runners = makeRunners(order)
    const { log, calls } = makeLog()
    const found = classifyExchangeFiles(DIR, ["import.xml", "offers.xml", "import_files"])

    const ran = await importCatalogFiles(log, found, runners)

    expect(ran).toEqual({ imported: true, offers: true })
    expect(order).toEqual(["import", "offers"])
    expect(runners.import).toHaveBeenCalledWith([path.join(DIR, "import.xml")])
    expect(runners.offers).toHaveBeenCalledWith([path.join(DIR, "offers.xml")])
    expect(calls).toEqual(["exchange.catalog.imported", "exchange.offers.imported"])
  })

  it("picks up the CommerceML 2.08+ names like import0_1.xml and offers0_1.xml", async () => {
    const order: string[] = []
    const runners = makeRunners(order)
    const found = classifyExchangeFiles(DIR, ["offers0_1.xml", "import0_1.xml"])

    await importCatalogFiles(makeLog().log, found, runners)

    expect(order).toEqual(["import", "offers"])
    expect(runners.import).toHaveBeenCalledWith([path.join(DIR, "import0_1.xml")])
    expect(runners.offers).toHaveBeenCalledWith([path.join(DIR, "offers0_1.xml")])
  })

  it("runs only the workflow whose file arrived", async () => {
    const onlyImport: string[] = []
    await importCatalogFiles(makeLog().log, classifyExchangeFiles(DIR, ["import.xml"]), makeRunners(onlyImport))
    expect(onlyImport).toEqual(["import"])

    const onlyOffers: string[] = []
    await importCatalogFiles(makeLog().log, classifyExchangeFiles(DIR, ["offers.xml"]), makeRunners(onlyOffers))
    expect(onlyOffers).toEqual(["offers"])

    const none: string[] = []
    const ran = await importCatalogFiles(makeLog().log, classifyExchangeFiles(DIR, []), makeRunners(none))
    expect(none).toEqual([])
    expect(ran).toEqual({ imported: false, offers: false })
  })

  it("does not run the offers when the catalog import fails, and names the failed workflow", async () => {
    const order: string[] = []
    const runners = makeRunners(order)
    runners.import.mockRejectedValueOnce(new Error("boom"))
    const state: { workflow?: string } = {}

    await expect(
      importCatalogFiles(makeLog().log, classifyExchangeFiles(DIR, ["import.xml", "offers.xml"]), runners, state)
    ).rejects.toThrow("boom")
    expect(runners.offers).not.toHaveBeenCalled()
    expect(state.workflow).toBe("onec-import-workflow")
  })

  describe("by the filename of the mode=import call", () => {
    const both = () => classifyExchangeFiles(DIR, ["import.xml", "offers.xml"])

    it("filename=import.xml with both files present runs only the catalog import", async () => {
      const order: string[] = []
      const { log, calls } = makeLog()
      const ran = await importCatalogFiles(log, both(), makeRunners(order), {}, workflowForFilename("import.xml"))
      expect(order).toEqual(["import"])
      expect(ran).toEqual({ imported: true, offers: false })
      expect(calls).toEqual(["exchange.catalog.imported"])
    })

    it("filename=offers.xml runs only the offers", async () => {
      const order: string[] = []
      const { log, calls } = makeLog()
      const ran = await importCatalogFiles(log, both(), makeRunners(order), {}, workflowForFilename("offers.xml"))
      expect(order).toEqual(["offers"])
      expect(ran).toEqual({ imported: false, offers: true })
      expect(calls).toEqual(["exchange.offers.imported"])
    })

    it("no filename, or one that is neither, runs both in order", async () => {
      for (const filename of [undefined, "", "exchange.zip", "import_files/ab/cd.jpg"]) {
        const order: string[] = []
        await importCatalogFiles(makeLog().log, both(), makeRunners(order), {}, workflowForFilename(filename))
        expect(order).toEqual(["import", "offers"])
      }
    })

    it("matches by basename, the CommerceML 2.08+ names included", () => {
      expect(workflowForFilename("import0_1.xml")).toBe("import")
      expect(workflowForFilename("offers0_1.xml")).toBe("offers")
      expect(workflowForFilename("sub/dir/offers.xml")).toBe("offers")
      expect(workflowForFilename("../import.xml")).toBe("import")
      expect(workflowForFilename("prices.xml")).toBeUndefined()
    })
  })
})
