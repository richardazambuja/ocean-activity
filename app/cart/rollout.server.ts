import { CartError } from "./domain";

export function cartCustomerAllowed(customerId: string) {
  // The signed identity and native company/location permissions are checked by the proxy.
  // Production persistence has no per-customer pilot enrollment.
  return /^\d{1,20}$/.test(customerId);
}

export function requireCartCustomer(customerId: string) {
  if (!cartCustomerAllowed(customerId))
    throw new CartError(403, "Persistência indisponível para este cliente");
}
