import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";

import { showActionGate } from "@/lib/adsgram";
import { useMesobeStatus } from "@/lib/mesobe";

interface AdsgramGateLinkProps {
  to: string;
  children: ReactNode;
  className?: string;
  current?: boolean;
  gate?: boolean;
  onNavigate?: () => void;
}

export function AdsgramGateLink({
  to,
  children,
  className,
  current = false,
  gate = false,
  onNavigate,
}: AdsgramGateLinkProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { data: status } = useMesobeStatus();
  const [pending, setPending] = useState(false);
  const [fallback, setFallback] = useState("");
  const locked = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function transition() {
    if (locked.current) return;
    locked.current = true;
    setPending(true);
    setFallback("");

    if (!status?.adProviders.adsgram || !status.actionGateBlockId) {
      navigate(to);
      onNavigate?.();
      locked.current = false;
      return;
    }

    try {
      await showActionGate(status.actionGateBlockId, status.debug);
      if (!mounted.current) return;
      navigate(to);
      onNavigate?.();
    } catch (failure) {
      if (mounted.current) {
        setFallback(
          failure instanceof Error
            ? failure.message
            : "The ad could not be opened.",
        );
      }
    } finally {
      if (mounted.current) setPending(false);
      locked.current = false;
    }
  }

  function continueWithoutAd() {
    setFallback("");
    navigate(to);
    onNavigate?.();
  }

  return (
    <>
      <Link
        to={to}
        className={className}
        aria-current={current ? "page" : undefined}
        aria-busy={pending}
        onClick={(event) => {
          if (
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          ) {
            return;
          }
          event.preventDefault();
          if (location.pathname === to) return;
          if (!gate) {
            navigate(to);
            onNavigate?.();
            return;
          }
          void transition();
        }}
      >
        {children}
      </Link>
      {fallback && (
        <div className="ad-gate-backdrop">
          <section
            className="ad-gate-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ad-gate-title"
          >
            <h2 id="ad-gate-title">Continue to your tab?</h2>
            <p>{fallback}</p>
            <button
              type="button"
              className="ad-gate-retry"
              onClick={() => void transition()}
            >
              Continue with ad
            </button>
            <button
              type="button"
              className="ad-gate-continue"
              onClick={continueWithoutAd}
            >
              Continue without ad
            </button>
          </section>
        </div>
      )}
    </>
  );
}
