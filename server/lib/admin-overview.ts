import { and, count, eq, sql } from "drizzle-orm";

import { utcDayStart } from "../../shared/games.js";
import { getDb, schema } from "../db.js";

const { accessGates, adViews, mesobeWallets, socialTaskClaims, telegramBotUsers } =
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
  const dayStart = utcDayStart(Date.now());
  const [adTasks] = await db
    .select({
      total: count(),
      today: sql<number>`count(*) filter (where ${adViews.creditedAt} >= ${dayStart} and ${adViews.creditedAt} < ${dayStart + 86_400_000})::int`,
    })
    .from(adViews)
    .where(and(eq(adViews.adType, "task"), eq(adViews.status, "credited")));

  return {
    totalUsers: Number(users.rows[0]?.total ?? 0),
    completedTasks: tasks?.total ?? 0,
    completedAdTasks: adTasks?.total ?? 0,
    completedAdTasksToday: adTasks?.today ?? 0,
  };
}
