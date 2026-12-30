import { and, desc, eq, gte, sql } from "drizzle-orm";

import { ETB_PER_AD, MESOBE_PER_AD } from "../../shared/economics.js";
import { getDb, schema } from "../db.js";
import { json, requireTelegramUser } from "./mesobe.js";
import { creditReferrerCommission } from "./referrals.js";

const {
  dailyBonusAdViews,
  dailyBonusClaims,
  mesobeWallets,
  redeemCodeClaims,
  redeemCodes,
  rewardEvents,
  walletDepositRequests,
  walletPayoutAddresses,
  walletWithdrawalRequests,
} = schema;

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type Currency = "MESOBE" | "ETB" | "USDT";
export const ETB_PER_USDT = 200;
const METHOD_BY_CURRENCY = { ETB: "telebirr", USDT: "usdt_bep20" } as const;

export class WalletError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function respondWallet(run: () => Promise<unknown>) {
  try {
    return json(await run());
  } catch (error) {
    if (error instanceof WalletError) {
      return json({ error: error.message }, error.status);
    }
    if (isUniqueViolation(error)) {
      return json({ error: "This reference was already submitted." }, 409);
    }
    console.error("[wallet] unexpected error", error);
    return json({ error: "Something went wrong. Try again." }, 500);
  }
}

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { code, cause } = error as { code?: string; cause?: unknown };
  return code === "23505" || isUniqueViolation(cause);
}

export function depositDestinations() {
  return {
    telebirr: {
      account: process.env.APP_TELEBIRR_ACCOUNT?.trim() || null, // config-ok: deploy setting
      name: process.env.APP_TELEBIRR_NAME?.trim() || null, // config-ok: deploy setting
    },
    usdtBep20: {
      address: process.env.APP_USDT_BEP20_ADDRESS?.trim() || null, // config-ok: deploy setting
    },
  };
}

export function etbCentsFromMesobe(mesobe: number) {
  return Math.floor((mesobe * ETB_PER_AD * 100) / MESOBE_PER_AD);
}

export function mesobeFromEtbCents(etbCents: number) {
  return Math.floor((etbCents * MESOBE_PER_AD) / (ETB_PER_AD * 100));
}

export function toMinorUnits(currency: Currency, amount: number) {
  if (currency === "MESOBE") {
    if (!Number.isSafeInteger(amount)) {
      throw new WalletError("Enter a whole MESOBE amount.", 400);
    }
    return amount;
  }
  const cents = Math.round(amount * 100);
  if (Math.abs(cents - amount * 100) > 1e-6) {
    throw new WalletError("Use at most two decimal places.", 400);
  }
  return cents;
}

export async function ensureWallet(tx: Tx, telegramId: string) {
  await tx.insert(mesobeWallets).values({ telegramId }).onConflictDoNothing();
}

export async function writeLedger(
  tx: Tx,
  entry: {
    eventKey: string;
    telegramId: string;
    adType: string;
    source: string;
    currency: Currency;
    amount: number;
  },
) {
  await tx.insert(rewardEvents).values({
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    ...entry,
  });
}

function balanceColumn(currency: Currency) {
  if (currency === "MESOBE") return mesobeWallets.balance;
  if (currency === "ETB") return mesobeWallets.etbCents;
  return mesobeWallets.usdtCents;
}

export async function getBalances(telegramId: string) {
  const [wallet] = await getDb()
    .select()
    .from(mesobeWallets)
    .where(eq(mesobeWallets.telegramId, telegramId));
  return {
    MESOBE: wallet?.balance ?? 0,
    ETB: wallet?.etbCents ?? 0,
    USDT: wallet?.usdtCents ?? 0,
  };
}

export async function listOwnDeposits(telegramId: string) {
  return getDb()
    .select()
    .from(walletDepositRequests)
    .where(eq(walletDepositRequests.telegramId, telegramId))
    .orderBy(desc(walletDepositRequests.createdAt))
    .limit(20);
}

export async function requestDeposit(
  telegramId: string,
  input: {
    currency: "ETB" | "USDT";
    amount: number;
    proofRef: string;
    proofUrl: string | null;
  },
) {
  const amountCents = toMinorUnits(input.currency, input.amount);
  if (amountCents <= 0) {
    throw new WalletError("Enter an amount greater than zero.", 400);
  }
  const [deposit] = await getDb()
    .insert(walletDepositRequests)
    .values({
      id: crypto.randomUUID(),
      telegramId,
      currency: input.currency,
      method: METHOD_BY_CURRENCY[input.currency],
      amountCents,
      status: "pending",
      proofRef: input.proofRef,
      proofUrl: input.proofUrl,
      createdAt: Date.now(),
    })
    .returning();
  return deposit!;
}

export function adminTelegramIds() {
  return new Set(
    (process.env.ADMIN_TELEGRAM_IDS ?? "") // config-ok: deploy setting
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

export function requireAdmin(request: { headers: Headers }): string | Response {
  const user = requireTelegramUser(request);
  if (user instanceof Response) return user;
  if (!adminTelegramIds().has(user)) {
    return json({ error: "Admins only." }, 403);
  }
  return user;
}

export async function listDepositsByStatus(status: string) {
  return getDb()
    .select()
    .from(walletDepositRequests)
    .where(eq(walletDepositRequests.status, status))
    .orderBy(desc(walletDepositRequests.createdAt))
    .limit(100);
}

export async function approveDeposit(adminId: string, id: string) {
  return getDb().transaction(async (tx) => {
    const [deposit] = await tx
      .select()
      .from(walletDepositRequests)
      .where(eq(walletDepositRequests.id, id))
      .for("update");
    if (!deposit) throw new WalletError("Deposit not found.", 404);
    if (deposit.status !== "pending") {
      throw new WalletError(`This deposit is already ${deposit.status}.`, 409);
    }

    const now = Date.now();
    const [approved] = await tx
      .update(walletDepositRequests)
      .set({ status: "approved", reviewedBy: adminId, reviewedAt: now })
      .where(
        and(
          eq(walletDepositRequests.id, id),
          eq(walletDepositRequests.status, "pending"),
        ),
      )
      .returning();

    await ensureWallet(tx, deposit.telegramId);
    const currency = deposit.currency as Currency;
    await tx
      .update(mesobeWallets)
      .set({
        [currency === "ETB" ? "etbCents" : "usdtCents"]:
          sql`${balanceColumn(currency)} + ${deposit.amountCents}`,
      })
      .where(eq(mesobeWallets.telegramId, deposit.telegramId));
    await writeLedger(tx, {
      eventKey: `deposit:${id}`,
      telegramId: deposit.telegramId,
      adType: "deposit",
      source: deposit.method,
      currency,
      amount: deposit.amountCents,
    });
    return approved!;
  });
}

export async function rejectDeposit(adminId: string, id: string, note: string) {
  const [rejected] = await getDb()
    .update(walletDepositRequests)
    .set({
      status: "rejected",
      adminNote: note,
      reviewedBy: adminId,
      reviewedAt: Date.now(),
    })
    .where(
      and(
        eq(walletDepositRequests.id, id),
        eq(walletDepositRequests.status, "pending"),
      ),
    )
    .returning();
  if (!rejected) {
    throw new WalletError("Only pending deposits can be rejected.", 409);
  }
  return rejected;
}

function valueInEtbCents(currency: Currency, minor: number) {
  if (currency === "MESOBE") return etbCentsFromMesobe(minor);
  if (currency === "ETB") return minor;
  return minor * ETB_PER_USDT;
}

function fromEtbCents(currency: Currency, etbCents: number) {
  if (currency === "MESOBE") return mesobeFromEtbCents(etbCents);
  if (currency === "ETB") return etbCents;
  return Math.floor(etbCents / ETB_PER_USDT);
}

export async function swapBalance(
  telegramId: string,
  input: { from: Currency; to: Currency; amount: number },
) {
  if (input.from === input.to) {
    throw new WalletError("Choose two different coins to swap.", 400);
  }
  const requested = toMinorUnits(input.from, input.amount);
  if (requested <= 0) {
    throw new WalletError("Enter an amount greater than zero.", 400);
  }

  const creditFor = (minor: number) =>
    fromEtbCents(input.to, valueInEtbCents(input.from, minor));
  const credit = creditFor(requested);
  if (credit <= 0) {
    throw new WalletError("That amount is too small to swap.", 400);
  }
  let low = 1;
  let high = requested;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (creditFor(mid) >= credit) high = mid;
    else low = mid + 1;
  }
  const debit = low;

  return getDb().transaction(async (tx) => {
    await ensureWallet(tx, telegramId);
    const [wallet] = await tx
      .update(mesobeWallets)
      .set({
        [input.from === "MESOBE"
          ? "balance"
          : input.from === "ETB"
            ? "etbCents"
            : "usdtCents"]: sql`${balanceColumn(input.from)} - ${debit}`,
      })
      .where(
        and(
          eq(mesobeWallets.telegramId, telegramId),
          gte(balanceColumn(input.from), debit),
        ),
      )
      .returning({ telegramId: mesobeWallets.telegramId });
    if (!wallet) {
      throw new WalletError(
        `You do not have enough ${input.from} to swap.`,
        402,
      );
    }

    await tx
      .update(mesobeWallets)
      .set({
        [input.to === "MESOBE"
          ? "balance"
          : input.to === "ETB"
            ? "etbCents"
            : "usdtCents"]: sql`${balanceColumn(input.to)} + ${credit}`,
      })
      .where(eq(mesobeWallets.telegramId, telegramId));

    const swapId = crypto.randomUUID();
    await writeLedger(tx, {
      eventKey: `swap:${swapId}:out`,
      telegramId,
      adType: "swap",
      source: `swap_to_${input.to.toLowerCase()}`,
      currency: input.from,
      amount: -debit,
    });
    await writeLedger(tx, {
      eventKey: `swap:${swapId}:in`,
      telegramId,
      adType: "swap",
      source: `swap_from_${input.from.toLowerCase()}`,
      currency: input.to,
      amount: credit,
    });
    return { debit, credit, from: input.from, to: input.to };
  });
}

export const WITHDRAW_MIN_MINOR = { ETB: 10000, USDT: 50 } as const;
const WITHDRAW_METHOD = { ETB: "telebirr", USDT: "usdt_bep20" } as const;
const TELEBIRR_PHONE = /^(\+?251|0)?9\d{8}$/;
const BEP20_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

function normalizeDestination(currency: "ETB" | "USDT", raw: string) {
  if (currency === "ETB") {
    const phone = raw.replace(/[\s-]/g, "");
    if (!TELEBIRR_PHONE.test(phone)) {
      throw new WalletError("Enter a valid Telebirr phone number.", 400);
    }
    return phone;
  }
  if (!BEP20_ADDRESS.test(raw)) {
    throw new WalletError("Enter a valid USDT BEP20 address.", 400);
  }
  return raw;
}

export async function requestWithdrawal(
  telegramId: string,
  input: { currency: "ETB" | "USDT"; amount: number; destination: string },
) {
  const amountCents = toMinorUnits(input.currency, input.amount);
  const min = WITHDRAW_MIN_MINOR[input.currency];
  if (amountCents < min) {
    throw new WalletError(
      `Minimum withdrawal is ${(min / 100).toFixed(2)} ${input.currency}.`,
      400,
    );
  }
  const destination = normalizeDestination(input.currency, input.destination);

  return getDb().transaction(async (tx) => {
    await ensureWallet(tx, telegramId);
    const [wallet] = await tx
      .update(mesobeWallets)
      .set(
        input.currency === "ETB"
          ? { etbCents: sql`${mesobeWallets.etbCents} - ${amountCents}` }
          : { usdtCents: sql`${mesobeWallets.usdtCents} - ${amountCents}` },
      )
      .where(
        and(
          eq(mesobeWallets.telegramId, telegramId),
          gte(balanceColumn(input.currency), amountCents),
        ),
      )
      .returning({ telegramId: mesobeWallets.telegramId });
    if (!wallet) {
      throw new WalletError(
        `You do not have enough ${input.currency} to withdraw.`,
        402,
      );
    }

    const id = crypto.randomUUID();
    const [request] = await tx
      .insert(walletWithdrawalRequests)
      .values({
        id,
        telegramId,
        currency: input.currency,
        method: WITHDRAW_METHOD[input.currency],
        amountCents,
        destination,
        status: "pending",
        createdAt: Date.now(),
      })
      .returning();
    await writeLedger(tx, {
      eventKey: `withdrawal:${id}:debit`,
      telegramId,
      adType: "withdrawal",
      source: WITHDRAW_METHOD[input.currency],
      currency: input.currency,
      amount: -amountCents,
    });
    return request!;
  });
}

export async function listOwnWithdrawals(telegramId: string) {
  return getDb()
    .select()
    .from(walletWithdrawalRequests)
    .where(eq(walletWithdrawalRequests.telegramId, telegramId))
    .orderBy(desc(walletWithdrawalRequests.createdAt))
    .limit(20);
}

export async function getPayoutAddresses(telegramId: string) {
  const [row] = await getDb()
    .select()
    .from(walletPayoutAddresses)
    .where(eq(walletPayoutAddresses.telegramId, telegramId));
  return {
    telebirr: row?.telebirrPhone ?? null,
    usdtBep20: row?.usdtBep20Address ?? null,
  };
}

export async function savePayoutAddresses(
  telegramId: string,
  input: { telebirr?: string | undefined; usdtBep20?: string | undefined },
) {
  const telebirrPhone =
    input.telebirr === undefined
      ? undefined
      : input.telebirr === ""
        ? null
        : normalizeDestination("ETB", input.telebirr);
  const usdtBep20Address =
    input.usdtBep20 === undefined
      ? undefined
      : input.usdtBep20 === ""
        ? null
        : normalizeDestination("USDT", input.usdtBep20);
  const updates = {
    ...(telebirrPhone !== undefined && { telebirrPhone }),
    ...(usdtBep20Address !== undefined && { usdtBep20Address }),
    updatedAt: Date.now(),
  };
  await getDb()
    .insert(walletPayoutAddresses)
    .values({
      telegramId,
      telebirrPhone: telebirrPhone ?? null,
      usdtBep20Address: usdtBep20Address ?? null,
      updatedAt: updates.updatedAt,
    })
    .onConflictDoUpdate({
      target: walletPayoutAddresses.telegramId,
      set: updates,
    });
  return getPayoutAddresses(telegramId);
}

const REDEEM_CODE = /^[A-Z0-9_-]{4,32}$/;

export async function createRedeemCode(input: {
  code: string;
  amountMesobe: number;
  maxRedemptions: number;
}) {
  const code = input.code.trim().toUpperCase();
  if (!REDEEM_CODE.test(code)) {
    throw new WalletError("Use 4-32 letters, digits, _ or -.", 400);
  }
  const [created] = await getDb()
    .insert(redeemCodes)
    .values({
      code,
      amountMesobe: input.amountMesobe,
      maxRedemptions: input.maxRedemptions,
      createdAt: Date.now(),
    })
    .onConflictDoNothing()
    .returning();
  if (!created) throw new WalletError("This code already exists.", 409);
  return created;
}

export async function listRedeemCodes() {
  return getDb()
    .select()
    .from(redeemCodes)
    .orderBy(desc(redeemCodes.createdAt))
    .limit(200);
}

export async function redeemCode(telegramId: string, rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(redeemCodes)
      .where(eq(redeemCodes.code, code))
      .for("update");
    if (!row) throw new WalletError("Code not found.", 404);
    if (row.redeemedCount >= row.maxRedemptions) {
      throw new WalletError("This code has been fully used.", 409);
    }

    const [claim] = await tx
      .insert(redeemCodeClaims)
      .values({ code, telegramId, createdAt: Date.now() })
      .onConflictDoNothing()
      .returning();
    if (!claim) throw new WalletError("You already redeemed this code.", 409);

    await tx
      .update(redeemCodes)
      .set({ redeemedCount: sql`${redeemCodes.redeemedCount} + 1` })
      .where(eq(redeemCodes.code, code));
    await ensureWallet(tx, telegramId);
    await tx
      .update(mesobeWallets)
      .set({ balance: sql`${balanceColumn("MESOBE")} + ${row.amountMesobe}` })
      .where(eq(mesobeWallets.telegramId, telegramId));
    await writeLedger(tx, {
      eventKey: `redeem:${code}:${telegramId}`,
      telegramId,
      adType: "redeem",
      source: "redeem_code",
      currency: "MESOBE",
      amount: row.amountMesobe,
    });
    await creditReferrerCommission(
      tx,
      telegramId,
      row.amountMesobe,
      `redeem:${code}:${telegramId}`,
    );
    return { credited: row.amountMesobe };
  });
}

export const DAILY_BONUS_MESOBE = 100;

function utcDay(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

export async function getDailyBonusStatus(telegramId: string) {
  const day = utcDay();
  const [claim] = await getDb()
    .select({ telegramId: dailyBonusClaims.telegramId })
    .from(dailyBonusClaims)
    .where(
      and(
        eq(dailyBonusClaims.telegramId, telegramId),
        eq(dailyBonusClaims.day, day),
      ),
    );
  const [adView] = await getDb()
    .select({ telegramId: dailyBonusAdViews.telegramId })
    .from(dailyBonusAdViews)
    .where(
      and(
        eq(dailyBonusAdViews.telegramId, telegramId),
        eq(dailyBonusAdViews.day, day),
      ),
    );
  return {
    amount: DAILY_BONUS_MESOBE,
    claimedToday: Boolean(claim),
    adWatchedToday: Boolean(adView),
  };
}

export async function completeDailyBonusAd(telegramId: string) {
  const day = utcDay();
  return getDb().transaction(async (tx) => {
    const [claim] = await tx
      .select({ telegramId: dailyBonusClaims.telegramId })
      .from(dailyBonusClaims)
      .where(
        and(
          eq(dailyBonusClaims.telegramId, telegramId),
          eq(dailyBonusClaims.day, day),
        ),
      );
    if (claim) throw new WalletError("You already claimed today's bonus.", 409);

    await tx
      .insert(dailyBonusAdViews)
      .values({ telegramId, day, completedAt: Date.now() })
      .onConflictDoNothing();
    return { adWatched: true };
  });
}

export async function claimDailyBonus(telegramId: string) {
  const day = utcDay();
  return getDb().transaction(async (tx) => {
    const [adView] = await tx
      .select({ telegramId: dailyBonusAdViews.telegramId })
      .from(dailyBonusAdViews)
      .where(
        and(
          eq(dailyBonusAdViews.telegramId, telegramId),
          eq(dailyBonusAdViews.day, day),
        ),
      );
    if (!adView) throw new WalletError("Watch the daily bonus ad first.", 403);

    const [claim] = await tx
      .insert(dailyBonusClaims)
      .values({ telegramId, day, createdAt: Date.now() })
      .onConflictDoNothing()
      .returning();
    if (!claim)
      throw new WalletError("You already claimed today's bonus.", 409);

    await ensureWallet(tx, telegramId);
    await tx
      .update(mesobeWallets)
      .set({ balance: sql`${balanceColumn("MESOBE")} + ${DAILY_BONUS_MESOBE}` })
      .where(eq(mesobeWallets.telegramId, telegramId));
    await writeLedger(tx, {
      eventKey: `daily:${day}:${telegramId}`,
      telegramId,
      adType: "daily_bonus",
      source: "daily_bonus",
      currency: "MESOBE",
      amount: DAILY_BONUS_MESOBE,
    });
    await creditReferrerCommission(
      tx,
      telegramId,
      DAILY_BONUS_MESOBE,
      `daily:${day}:${telegramId}`,
    );
    return { credited: DAILY_BONUS_MESOBE };
  });
}

export async function listWithdrawalsByStatus(status: string) {
  return getDb()
    .select()
    .from(walletWithdrawalRequests)
    .where(eq(walletWithdrawalRequests.status, status))
    .orderBy(desc(walletWithdrawalRequests.createdAt))
    .limit(100);
}

export async function completeWithdrawal(adminId: string, id: string) {
  return getDb().transaction(async (tx) => {
    const [request] = await tx
      .select()
      .from(walletWithdrawalRequests)
      .where(eq(walletWithdrawalRequests.id, id))
      .for("update");
    if (!request) throw new WalletError("Withdrawal not found.", 404);
    if (request.status !== "pending") {
      throw new WalletError(
        `This withdrawal is already ${request.status}.`,
        409,
      );
    }
    const [completed] = await tx
      .update(walletWithdrawalRequests)
      .set({ status: "completed", reviewedBy: adminId, reviewedAt: Date.now() })
      .where(eq(walletWithdrawalRequests.id, id))
      .returning();
    return completed!;
  });
}

export async function rejectWithdrawal(
  adminId: string,
  id: string,
  note: string,
) {
  return getDb().transaction(async (tx) => {
    const [request] = await tx
      .select()
      .from(walletWithdrawalRequests)
      .where(eq(walletWithdrawalRequests.id, id))
      .for("update");
    if (!request) throw new WalletError("Withdrawal not found.", 404);
    if (request.status !== "pending") {
      throw new WalletError(
        `This withdrawal is already ${request.status}.`,
        409,
      );
    }
    const currency = request.currency as "ETB" | "USDT";
    const [rejected] = await tx
      .update(walletWithdrawalRequests)
      .set({
        status: "rejected",
        adminNote: note,
        reviewedBy: adminId,
        reviewedAt: Date.now(),
      })
      .where(eq(walletWithdrawalRequests.id, id))
      .returning();
    await ensureWallet(tx, request.telegramId);
    await tx
      .update(mesobeWallets)
      .set(
        currency === "ETB"
          ? {
              etbCents: sql`${mesobeWallets.etbCents} + ${request.amountCents}`,
            }
          : {
              usdtCents: sql`${mesobeWallets.usdtCents} + ${request.amountCents}`,
            },
      )
      .where(eq(mesobeWallets.telegramId, request.telegramId));
    await writeLedger(tx, {
      eventKey: `withdrawal:${id}:refund`,
      telegramId: request.telegramId,
      adType: "withdrawal",
      source: "withdrawal_rejected",
      currency,
      amount: request.amountCents,
    });
    return rejected!;
  });
}
