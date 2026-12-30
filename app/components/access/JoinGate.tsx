import { appPath } from "@agent-native/core/client/api-path";
import { IconLock } from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import {
  Dialog,
  DialogDescription,
  DialogPopup,
  DialogTitle,
} from "@/components/ui/base-ui";
import { getTelegramInitData } from "@/lib/telegram";

interface AccessStatus {
  required: boolean;
  verified: boolean;
  authRequired?: boolean;
  error?: string;
  channels: { username: string; url: string }[];
}

async function accessApi<T>(
  path: "status" | "verify",
  method: "GET" | "POST",
): Promise<T> {
  const response = await fetch(appPath(`/api/access/${path}`), {
    method,
    headers: { "x-telegram-init-data": getTelegramInitData() },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? "Something went wrong. Try again.");
  }
  return data as T;
}

export function JoinGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [missing, setMissing] = useState<string[]>([]);
  const [message, setMessage] = useState("");

  const status = useQuery({
    queryKey: ["access-status"],
    queryFn: () => accessApi<AccessStatus>("status", "GET"),
    retry: false,
  });

  const verify = useMutation({
    mutationFn: () =>
      accessApi<{ verified: boolean; missing: string[] }>("verify", "POST"),
    onSuccess: (result) => {
      setMissing(result.missing);
      if (result.verified) {
        setMessage("");
        queryClient.setQueryData<AccessStatus>(["access-status"], (current) =>
          current ? { ...current, verified: true } : current,
        );
      } else {
        setMessage("Join the channels below, then verify again.");
      }
    },
    onMutate: () => setMessage(""),
  });

  if (status.isPending) return null;

  const open =
    status.isError || (!!status.data?.required && !status.data.verified);
  return (
    <>
      {children}
      <Dialog open={open}>
        <DialogPopup
          className="join-gate-overlay"
          backdropClassName="join-gate-backdrop"
          showClose={false}
        >
          <div className="join-gate-panel">
            <span className="join-gate-icon">
              <IconLock size={26} />
            </span>
            <DialogTitle>Join to continue</DialogTitle>
            {status.isError ? (
              <>
                <DialogDescription>
                  We couldn’t verify your channel membership. Check your
                  Telegram connection and try again.
                </DialogDescription>
                <p className="join-gate-error" role="alert">
                  {status.error.message}
                </p>
                <button
                  className="camp-submit"
                  type="button"
                  onClick={() => void status.refetch()}
                  disabled={status.isFetching}
                >
                  {status.isFetching ? "Checking…" : "Retry membership check"}
                </button>
              </>
            ) : (
              <>
                <DialogDescription>
                  Join each required channel, then verify your membership to
                  unlock Mesobe Earn.
                </DialogDescription>
                {status.data?.authRequired && (
                  <p className="join-gate-message" role="status">
                    Open Mesobe Earn from Telegram to verify your membership.
                  </p>
                )}
                {status.data?.error && (
                  <p className="join-gate-error" role="alert">
                    {status.data.error}
                  </p>
                )}
                <ul className="join-gate-list">
                  {status.data?.channels.map((channel) => (
                    <li key={channel.username}>
                      <a
                        className="task-start"
                        href={channel.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(event) => {
                          const webApp = window.Telegram?.WebApp;
                          if (webApp?.openTelegramLink) {
                            event.preventDefault();
                            webApp.openTelegramLink(channel.url);
                          }
                        }}
                      >
                        Join @{channel.username}
                      </a>
                      {missing.includes(channel.username) && (
                        <span className="join-gate-missing" role="status">
                          Not joined yet
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                {message && (
                  <p className="join-gate-message" role="status">
                    {message}
                  </p>
                )}
                {verify.isError && (
                  <p className="join-gate-error" role="alert">
                    Membership verification failed: {verify.error.message}
                  </p>
                )}
                <button
                  className="camp-submit"
                  type="button"
                  onClick={() => verify.mutate()}
                  disabled={verify.isPending}
                >
                  {verify.isPending
                    ? "Checking membership…"
                    : verify.isError
                      ? "Retry verification"
                      : "Verify membership"}
                </button>
              </>
            )}
          </div>
        </DialogPopup>
      </Dialog>
    </>
  );
}
