import { sql } from "drizzle-orm";

import { getDb, schema } from "../db.js";

const { accessGates, mesobeWallets, telegramBotUsers } = schema;
export const ADMIN_USERS_PAGE_SIZE = 50;

export async function listAdminUsers(page: number, search: string) {
  const db = getDb();
  const needle = search.trim();
  const filter = needle
    ? sql`where user_ids.telegram_id ilike ${`%${needle}%`}`
    : sql``;
  const [result, countResult] = await Promise.all([
    db.execute(sql`
      with user_ids as (
        select ${telegramBotUsers.telegramId} as telegram_id from ${telegramBotUsers}
        union
        select ${mesobeWallets.telegramId} as telegram_id from ${mesobeWallets}
        union
        select ${accessGates.telegramId} as telegram_id from ${accessGates}
      )
      select user_ids.telegram_id as "telegramId",
        coalesce(${mesobeWallets.balance}, 0)::int as balance
      from user_ids
      left join ${mesobeWallets}
        on ${mesobeWallets.telegramId} = user_ids.telegram_id
      ${filter}
      order by user_ids.telegram_id
      limit ${ADMIN_USERS_PAGE_SIZE}
      offset ${(page - 1) * ADMIN_USERS_PAGE_SIZE}
    `),
    db.execute(sql`
      with user_ids as (
        select ${telegramBotUsers.telegramId} as telegram_id from ${telegramBotUsers}
        union
        select ${mesobeWallets.telegramId} as telegram_id from ${mesobeWallets}
        union
        select ${accessGates.telegramId} as telegram_id from ${accessGates}
      )
      select count(*)::int as total
      from user_ids
      ${filter}
    `),
  ]);
  const users = (result as { rows: { telegramId: string; balance: number }[] })
    .rows;
  const total = Number(
    (countResult as { rows: { total: number | string }[] }).rows[0]?.total ?? 0,
  );
  return {
    users,
    total,
    page,
    pageSize: ADMIN_USERS_PAGE_SIZE,
  };
}
