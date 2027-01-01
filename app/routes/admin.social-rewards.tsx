import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { AdminShell, useAdminAccess } from "@/components/admin/AdminShell";
import { walletApi } from "@/lib/wallet";

type Rewards = { channel: number; bot: number };

const rewardTypes: {
  kind: keyof Rewards;
  title: string;
  description: string;
}[] = [
  {
    kind: "channel",
    title: "Channel join",
    description: "Reward paid for each verified channel or group join.",
  },
  {
    kind: "bot",
    title: "Bot start",
    description: "Reward paid for each bot task; starts are self-reported.",
  },
];

export function meta() {
  return [
    { title: "Campaign rewards · Mesobe Earn" },
    { name: "description", content: "Manage channel and bot task rewards" },
  ];
}

export default function AdminSocialRewardsRoute() {
  const queryClient = useQueryClient();
  const access = useAdminAccess();
  const queryKey = ["admin-social-task-rewards"];
  const [draft, setDraft] = useState<Partial<Record<keyof Rewards, string>>>(
    {},
  );
  const settings = useQuery({
    queryKey,
    queryFn: () => walletApi<Rewards>("admin/social-task-rewards"),
    retry: false,
    enabled: access.data?.isAdmin === true,
  });
  const update = useMutation({
    mutationFn: (input: { kind: keyof Rewards; reward: number }) =>
      walletApi<Rewards>("admin/social-task-rewards", { body: input }),
    onSuccess: (next) => {
      queryClient.setQueryData(queryKey, next);
      setDraft({});
      void queryClient.invalidateQueries({ queryKey: ["social-mine"] });
    },
  });

  return (
    <AdminShell title="Campaign rewards">
      <section className="admin-provider-section">
        <p className="admin-provider-intro">
          Set the MESOBE paid for each new channel join or bot start. Existing
          tasks keep their saved reward.
        </p>
        {settings.isPending && <div className="admin-skeleton" />}
        {settings.isError && (
          <div className="admin-notice admin-notice-error" role="alert">
            <strong>Could not load campaign rewards</strong>
            <p>{settings.error.message}</p>
            <button
              className="admin-button admin-button-secondary"
              onClick={() => void settings.refetch()}
              disabled={settings.isFetching}
            >
              Try again
            </button>
          </div>
        )}
        {update.isError && (
          <p className="admin-feedback" role="alert">
            {update.error.message}
          </p>
        )}
        {settings.data && (
          <div className="admin-provider-grid">
            {rewardTypes.map(({ kind, title, description }) => {
              const value = draft[kind] ?? String(settings.data[kind]);
              return (
                <form
                  className="admin-provider-card"
                  key={kind}
                  onSubmit={(event) => {
                    event.preventDefault();
                    update.mutate({ kind, reward: Number(value) });
                  }}
                >
                  <div className="admin-provider-card-head">
                    <div>
                      <h2>{title}</h2>
                      <p>{description}</p>
                    </div>
                  </div>
                  <label className="admin-reward-field">
                    <span>MESOBE per task</span>
                    <input
                      type="number"
                      min={1}
                      max={1_000_000}
                      step={1}
                      required
                      value={value}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          [kind]: event.target.value,
                        }))
                      }
                    />
                  </label>
                  <button
                    className="admin-button admin-button-primary"
                    type="submit"
                    disabled={update.isPending}
                  >
                    {update.isPending ? "Saving…" : "Save reward"}
                  </button>
                </form>
              );
            })}
          </div>
        )}
      </section>
    </AdminShell>
  );
}
