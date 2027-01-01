import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { showActionGate } from "@/lib/adsgram";
import { useMesobeStatus } from "@/lib/mesobe";
import { initOnclicka } from "@/lib/onclicka";
import { walletApi } from "@/lib/wallet";

import {
  isSafeBillboardAction,
  type BillboardSlide,
} from "../../shared/billboard";

function BillboardCard({
  slide,
  onAction,
}: {
  slide: BillboardSlide;
  onAction: (slide: BillboardSlide) => void;
}) {
  const [imageState, setImageState] = useState<"loading" | "ready" | "error">(
    "loading",
  );

  return (
    <article
      className="home-billboard-slide"
      style={{ aspectRatio: slide.aspectRatio.replace("/", " / ") }}
    >
      <div
        className={`home-billboard-media is-${imageState}`}
        aria-hidden="true"
      >
        {imageState !== "error" && (
          <img
            src={slide.imageUrl}
            alt=""
            loading="lazy"
            onLoad={() => setImageState("ready")}
            onError={() => setImageState("error")}
          />
        )}
      </div>
      <div className="home-billboard-shade" />
      <div className="home-billboard-copy">
        {slide.badge && (
          <span className="home-billboard-badge">{slide.badge}</span>
        )}
        <h2>{slide.title}</h2>
        <p>{slide.subtitle}</p>
        <button type="button" onClick={() => onAction(slide)}>
          {slide.ctaLabel}
        </button>
      </div>
    </article>
  );
}

export function HomeBillboard({
  onMessage,
}: {
  onMessage: (message: string) => void;
}) {
  const navigate = useNavigate();
  const status = useMesobeStatus().data;
  const slidesQuery = useQuery({
    queryKey: ["home-billboard"],
    queryFn: () => walletApi<BillboardSlide[]>("billboard"),
    retry: false,
    staleTime: 30_000,
  });
  const slides = slidesQuery.data ?? [];
  const [current, setCurrent] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const viewId = useRef(crypto.randomUUID());
  const tracked = useRef(new Set<string>());
  const resumeTimer = useRef<number | null>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (current >= slides.length) setCurrent(0);
  }, [current, slides.length]);

  useEffect(() => {
    const slide = slides[current];
    if (!slide || tracked.current.has(slide.id)) return;
    tracked.current.add(slide.id);
    void walletApi("billboard/events", {
      body: {
        slideId: slide.id,
        eventType: "impression",
        viewId: viewId.current,
      },
    }).catch(() => undefined);
  }, [current, slides]);

  useEffect(() => {
    if (paused || slides.length < 2) return;
    const timer = window.setInterval(() => {
      const next = (current + 1) % slides.length;
      track.current?.scrollTo({
        left: next * track.current.clientWidth,
        behavior: "smooth",
      });
      setCurrent(next);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [current, paused, slides.length]);

  useEffect(
    () => () => {
      if (resumeTimer.current) window.clearTimeout(resumeTimer.current);
    },
    [],
  );

  function pauseOnTouch() {
    setPaused(true);
    if (resumeTimer.current) window.clearTimeout(resumeTimer.current);
    resumeTimer.current = window.setTimeout(() => setPaused(false), 5000);
  }

  function scrollTo(index: number) {
    const next = (index + slides.length) % slides.length;
    track.current?.scrollTo({
      left: next * (track.current?.clientWidth ?? 0),
      behavior: "smooth",
    });
    setCurrent(next);
  }

  function handleScroll() {
    const element = track.current;
    if (!element || element.clientWidth === 0) return;
    setCurrent(Math.round(element.scrollLeft / element.clientWidth));
  }

  async function performAction(slide: BillboardSlide) {
    if (!isSafeBillboardAction(slide)) return;
    void walletApi("billboard/events", {
      body: { slideId: slide.id, eventType: "click", viewId: viewId.current },
    }).catch(() => undefined);

    try {
      if (slide.actionType === "route") {
        navigate(slide.actionValue);
      } else if (slide.actionType === "external_url") {
        window.open(slide.actionValue, "_blank", "noopener,noreferrer");
      } else if (slide.actionType === "telegram_link") {
        const telegram = window.Telegram?.WebApp;
        if (telegram?.openTelegramLink)
          telegram.openTelegramLink(slide.actionValue);
        else window.open(slide.actionValue, "_blank", "noopener,noreferrer");
      } else if (slide.provider === "adsgram") {
        if (!status?.adProviders.adsgram)
          throw new Error("Ads are unavailable right now.");
        await showActionGate(slide.actionValue, status.debug);
      } else if (slide.provider === "onclicka") {
        if (!status?.adProviders.onclicka)
          throw new Error("This ad is unavailable right now.");
        const show = await initOnclicka();
        await show();
      } else if (slide.provider === "custom") {
        window.open(slide.actionValue, "_blank", "noopener,noreferrer");
      }
    } catch (error) {
      onMessage(
        error instanceof Error
          ? error.message
          : "Could not open this promotion.",
      );
    }
  }

  if (slides.length === 0) return null;

  return (
    <section
      className="home-billboard"
      aria-label="Promotions"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={pauseOnTouch}
      onTouchEnd={pauseOnTouch}
    >
      <div className="home-billboard-track" ref={track} onScroll={handleScroll}>
        {slides.map((slide) => (
          <BillboardCard
            key={slide.id}
            slide={slide}
            onAction={performAction}
          />
        ))}
      </div>
      {slides.length > 1 && (
        <>
          <button
            className="home-billboard-arrow previous"
            type="button"
            aria-label="Previous promotion"
            onClick={() => scrollTo(current - 1)}
          >
            <IconChevronLeft size={21} />
          </button>
          <button
            className="home-billboard-arrow next"
            type="button"
            aria-label="Next promotion"
            onClick={() => scrollTo(current + 1)}
          >
            <IconChevronRight size={21} />
          </button>
          <div className="home-billboard-dots" aria-label="Choose promotion">
            {slides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                className={index === current ? "active" : ""}
                aria-label={`Show promotion ${index + 1}`}
                aria-current={index === current ? "true" : undefined}
                onClick={() => scrollTo(index)}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
