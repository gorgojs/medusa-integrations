import type { MedusaContainer } from "@medusajs/framework";
import {
  integrationProviderKey,
  upsertIntegrationWorkflow,
} from "@gorgo/medusa-integration";
import { updateRegionsWorkflow } from "@medusajs/medusa/core-flows";
import { getQuery } from "./utils";

const CLOUDPAYMENTS_PROVIDER_ID = integrationProviderKey(
  "cloudpayments",
  "cloudpayments-1",
);
const CLOUDPAYMENTS_PAYMENT_PROVIDER_ID = "pp_cloudpayments_cloudpayments";

const seedIntegration = async (container: MedusaContainer) => {
  const publicId = process.env.SEED_CLOUDPAYMENTS_PUBLIC_ID;
  const apiSecret = process.env.SEED_CLOUDPAYMENTS_API_SECRET;

  await upsertIntegrationWorkflow(container).run({
    input: {
      provider_id: CLOUDPAYMENTS_PROVIDER_ID,
      values: {
        ...(publicId ? { publicId } : {}),
        ...(apiSecret ? { apiSecret } : {}),
        capture: true,
        // receipts need an online cash register connected to the CloudPayments site
        useReceipt: false,
      },
    },
  });
};

/**
 * Offers CloudPayments in every region that pays in roubles. `seedRegions` creates them with
 * Medusa's default payment provider only, the way the starter does, so the provider this example
 * demonstrates is added here rather than in the region data. Updating `payment_providers`
 * replaces the region's providers, so the list carries over what those regions already have.
 * Every seeded region gets the same set, which is why one union covers them all.
 */
const seedRegionPaymentProviders = async (container: MedusaContainer) => {
  const { data: regions } = await getQuery(container).graph({
    entity: "region",
    fields: ["id", "currency_code", "payment_providers.id"],
  });
  const roubleRegions = regions.filter((region) => region.currency_code === "rub");

  const paymentProviderIds = new Set<string>(
    roubleRegions.flatMap((region) =>
      (region.payment_providers ?? []).flatMap((provider) =>
        provider ? [provider.id] : [],
      ),
    ),
  );
  paymentProviderIds.add(CLOUDPAYMENTS_PAYMENT_PROVIDER_ID);

  await updateRegionsWorkflow(container).run({
    input: {
      selector: { id: roubleRegions.map((region) => region.id) },
      update: { payment_providers: Array.from(paymentProviderIds) },
    },
  });
};

export const seedExampleData = async (container: MedusaContainer) => {
  await seedIntegration(container);
  await seedRegionPaymentProviders(container);
};
