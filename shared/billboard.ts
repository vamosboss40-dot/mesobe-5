export type BillboardActionType =
  | "route"
  | "external_url"
  | "ad_provider"
  | "telegram_link";

export type BillboardProvider = "adsgram" | "onclicka" | "custom";

export type BillboardSlide = {
  id: string;
  title: string;
  subtitle: string;
  badge: string | null;
  imageUrl: string;
  aspectRatio: "16/9" | "21/9";
  ctaLabel: string;
  actionType: BillboardActionType;
  actionValue: string;
  provider: BillboardProvider | null;
  isActive: boolean;
  priority: number;
  startAt: number | null;
  endAt: number | null;
};

export function isSafeBillboardAction(
  slide: Pick<BillboardSlide, "actionType" | "actionValue" | "provider">,
): boolean {
  if (slide.actionType === "route") {
    if (
      !slide.actionValue.startsWith("/") ||
      slide.actionValue.startsWith("//")
    )
      return false;
    try {
      return (
        new URL(slide.actionValue, "https://mesobe.invalid").origin ===
        "https://mesobe.invalid"
      );
    } catch {
      return false;
    }
  }

  if (slide.actionType === "ad_provider") {
    if (slide.provider === "adsgram")
      return /^[a-zA-Z0-9_-]{1,80}$/.test(slide.actionValue);
    if (slide.provider === "onclicka")
      return /^\d{1,20}$/.test(slide.actionValue);
    return (
      slide.provider === "custom" &&
      isSafeBillboardAction({
        actionType: "external_url",
        actionValue: slide.actionValue,
        provider: slide.provider,
      })
    );
  }

  let url: URL;
  try {
    url = new URL(slide.actionValue);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;

  if (slide.actionType === "external_url") return true;
  if (slide.actionType === "telegram_link") {
    return url.hostname === "t.me" || url.hostname === "telegram.me";
  }
  return false;
}
