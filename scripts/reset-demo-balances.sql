-- One-time reset of demo balances. Run manually against production, after
-- the reward_events migration. Does not delete ad_views (audit history).
--
-- Step 1: preview wallets whose balance is not backed by the ledger.
-- SELECT w.telegram_id, w.balance, COALESCE(SUM(e.amount), 0) AS ledger_total
--   FROM melon_wallets w
--   LEFT JOIN reward_events e ON e.telegram_id = w.telegram_id
--  GROUP BY w.telegram_id, w.balance
-- HAVING w.balance <> COALESCE(SUM(e.amount), 0);
--
-- Step 2: apply. Every wallet balance is set to its verified ledger total
-- (0 for wallets with no verified rewards), and task cooldowns are cleared.

BEGIN;

UPDATE melon_wallets w
   SET balance = COALESCE(
         (SELECT SUM(e.amount) FROM reward_events e WHERE e.telegram_id = w.telegram_id),
         0),
       next_task_available_at = 0
 WHERE w.balance <> COALESCE(
         (SELECT SUM(e.amount) FROM reward_events e WHERE e.telegram_id = w.telegram_id),
         0)
    OR w.next_task_available_at <> 0;

COMMIT;
