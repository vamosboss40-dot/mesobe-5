import { fail } from "@agent-native/core/action";

import { requireAdmin } from "../server/lib/wallet.js";

export async function requireBroadcastAdmin(requestHeaders?: Headers) {
  const admin = requireAdmin({ headers: requestHeaders ?? new Headers() });
  if (admin instanceof Response) {
    const body = await admin
      .clone()
      .json()
      .catch(() => null);
    fail(body?.error ?? "Admin access required.", {
      errorCode: "admin_required",
      statusCode: admin.status,
    });
  }
  return admin;
}
