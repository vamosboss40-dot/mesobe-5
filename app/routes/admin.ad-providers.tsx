import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { AdminShell, useAdminAccess } from "@/components/admin/AdminShell";
import { walletApi } from "@/lib/wallet";

type AdProvider = "adsgram" | "monetag" | "tads";
type AdProviderSettings = Record<AdProvider, boolean>;

const providers: {
  id: AdProvider;
  name: string;
  description: string;
}[] = [
  {
    id: "adsgram",
    name: "Adsgram",
    description: "Rewarded, interstitial, task and spin ads.",
  },
  {
    id: "monetag",
    name: "Monetag",
    description: "Rewarded popup ads in the Monetag tab on the Earn page.",
  },
  {
    id: "tads",
    name: "TADS",
    description: "Fullscreen rewarded ads in the TADS tab on the Earn page.",
  },
];

export function meta() {
  return [
    { title: "Ad providers · Mesobe Earn" },
    {
      name: "description",
      content: "Manage Adsgram, Monetag and TADS availability",
    },
  ];
}

export default function AdminAdProvidersRoute() {
  const queryClient = useQueryClient();
  const access = useAdminAccess();
  const queryKey = ["admin-ad-providers"];
  const settings = useQuery({
    queryKey,
    queryFn: () => walletApi<AdProviderSettings>("admin/ad-providers"),
    retry: false,
    enabled: access.data?.isAdmin === true,
  });
  const update = useMutation({
    mutationFn: (input: { provider: AdProvider; enabled: boolean }) =>
      walletApi<AdProviderSettings>("admin/ad-providers", { body: input }),
    onSuccess: (next) => {
      queryClient.setQueryData(queryKey, next);
      void queryClient.invalidateQueries({ queryKey: ["mesobe-status"] });
    },
  });

  return (
    <AdminShell title="Ad providers">
      <section className="admin-provider-section">
        <div className="admin-section-heading">
          <span>Provider availability</span>
        </div>
        <p className="admin-provider-intro">
          Each provider can be paused or resumed independently. Changes apply to
          new ad requests right away.
        </p>
        {settings.isPending && <div className="admin-skeleton" />}
        {settings.isError && (
          <div className="admin-notice admin-notice-error" role="alert">
            <strong>Could not load provider settings</strong>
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
            {providers.map(({ id, name, description }) => {
              const enabled = settings.data[id];
              return (
                <article className="admin-provider-card" key={id}>
                  <div className="admin-provider-card-head">
                    <div>
                      <h2>{name}</h2>
                      <p>{description}</p>
                    </div>
                    <span
                      className={`admin-provider-status${enabled ? " is-enabled" : ""}`}
                    >
                      {enabled ? "Enabled" : "Disabled"}
                    </span>
                  </div>
                  <button
                    className={`admin-provider-toggle${enabled ? " is-enabled" : ""}`}
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    disabled={update.isPending}
                    onClick={() =>
                      update.mutate({ provider: id, enabled: !enabled })
                    }
                  >
                    <span
                      className="admin-provider-toggle-track"
                      aria-hidden="true"
                    >
                      <span />
                    </span>
                    {update.isPending
                      ? "Saving…"
                      : enabled
                        ? `Disable ${name}`
                        : `Enable ${name}`}
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </AdminShell>
  );
}
