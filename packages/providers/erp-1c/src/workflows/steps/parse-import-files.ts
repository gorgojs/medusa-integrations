import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import { CommerceMlImportParser } from "commerceml-parser";
import {
  Catalog,
  Classifier,
  ClassifierGroup,
  ClassifierProperty,
  Product,
} from "../../types/commerceml";
import { createReadStream } from "fs";
import { MedusaError } from "@medusajs/utils";
import { INTEGRATION_MODULE, IntegrationModuleService } from "@gorgo/medusa-integration";
import { ParseFileStepInput, ProviderKeys } from "../../types";
import { onecLog } from "../../lib/exchange-run";

export const parseImportFilesStep = createStep(
  "parse-import-files",
  async (filePaths: ParseFileStepInput, { container }) => {
    const logger = onecLog(container, "import");
    const importParser = new CommerceMlImportParser();

    const catalogs: Catalog[] = [];
    const properties: ClassifierProperty[] = [];
    const products: Product[] = [];
    const classifierGroups: ClassifierGroup[] = [];
    let classifier: Classifier | undefined;

    importParser.onClassifier((cl) => {
      classifier = cl;
    });
    importParser.onClassifierProperty((cp) => {
      properties.push(cp);
    });
    importParser.onClassifierGroup((cg) => {
      classifierGroups.push(cg);
    });
    importParser.onProduct((p) => {
      products.push(p);
    });
    importParser.onCatalog((c) => {
      catalogs.push(c);
    });

    try {
      if (filePaths) {
        logger.info(`Parsing import file: ${filePaths}`);
        await Promise.all(
          filePaths.map((filePath) =>
            importParser.parse(createReadStream(filePath))
          )
        );
        await logger.event(
          "exchange.file.parsed",
          { name: "import.xml", files: filePaths.length, products: products.length },
          { message: `import.xml parsed: ${products.length} products` }
        );
      }
    } catch (e) {
      logger.stdout.error(
        `Failed to parse import file: ${(e as Error).message}`
      );
      throw e;
    }

    const integrationService: IntegrationModuleService =
      container.resolve(INTEGRATION_MODULE);
    const resolved = await integrationService.getResolvedOptions(
      ProviderKeys.ONEC
    );
    if (!resolved) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "1C integration is not configured or disabled."
      );
    }

    return new StepResponse({
      classifier,
      properties,
      classifierGroups,
      products,
      settings: resolved.options,
    });
  }
);
