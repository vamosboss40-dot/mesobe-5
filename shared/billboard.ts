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

export function isSafeBillboardImage(imageUrl: string): boolean {
  if (imageUrl.startsWith("/")) {
    try {
      const url = new URL(imageUrl, "https://mesobe.invalid");
      return (
        url.origin === "https://mesobe.invalid" &&
        url.pathname === "/api/billboard-image" &&
        [...url.searchParams.keys()].length === 1 &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          url.searchParams.get("id") ?? "",
        )
      );
    } catch {
      return false;
    }
  }
  try {
    const url = new URL(imageUrl);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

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
