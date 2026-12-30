import { count, sql } from "drizzle-orm";

import { getDb, schema } from "../db.js";

const { accessGates, mesobeWallets, socialTaskClaims, telegramBotUsers } =
  schema;

export async function getAdminOverview() {
  const db = getDb();
  const users = (await db.execute(sql`
    select count(*)::int as total
    from (
      select ${telegramBotUsers.telegramId} from ${telegramBotUsers}
      union
      select ${mesobeWallets.telegramId} from ${mesobeWallets}
      union
      select ${accessGates.telegramId} from ${accessGates}
    ) as user_ids
  `)) as { rows: { total: number | string }[] };
  const [tasks] = await db.select({ total: count() }).from(socialTaskClaims);

  return {
    totalUsers: Number(users.rows[0]?.total ?? 0),
    completedTasks: tasks?.total ?? 0,
  };
}
