export type DraftStage =
  "PREVIEW" | "CREATING" | "SUCCESS" | "UNKNOWN" | "FAILED";
export type DraftAddress = Record<string, string>;
export type DraftInput = {
  purchasingEntity: {
    purchasingCompany: {
      companyId: string;
      companyLocationId: string;
      companyContactId: string;
    };
  };
  billingAddress: DraftAddress;
  shippingAddress: DraftAddress;
  lineItems: Array<{
    variantId: string;
    quantity: number;
    uuid: string;
    customAttributes: Array<{ key: string; value: string }>;
  }>;
  presentmentCurrencyCode: "BRL";
  acceptAutomaticDiscounts: false;
  discountCodes: string[];
  visibleToCustomer: false;
  reserveInventoryUntil: null;
};
export type DraftPreview = {
  cartId: string;
  cartVersion: number;
  generation: string;
  contentHash: string;
  company: string;
  companyLocation: string;
  buyer: string;
  models: number;
  pieces: number;
  savedTotal: number;
  total: number;
  currency: "BRL";
  lines: Array<{
    variantId: string;
    productId: string;
    sku: string;
    title: string;
    quantity: number;
    savedPrice: number;
    currentPrice: number;
    inventory: number | null;
    tracked: boolean;
    origin: string;
  }>;
  billingAddress: DraftAddress;
  shippingAddress: DraftAddress;
  warnings: string[];
  blockers: string[];
  input: DraftInput;
};
export type DraftLink = {
  id: string;
  name: string;
  url: string;
  cartVersion: number;
  hasChanges: boolean;
  message: string;
};
export type DraftActionResult =
  | {
      kind: "preview";
      preview: DraftPreview;
      previewKey: string;
      message?: string;
    }
  | { kind: "success"; draft: DraftLink; message: string }
  | { kind: "pending"; message: string }
  | { kind: "error"; message: string };
