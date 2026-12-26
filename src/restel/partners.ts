import { getAllSpaces } from "@/lib/spaces";
import { sidoName } from "@/lib/platform";

const categories = ["rest", "refresh", "meditation", "healing"];
// Send only the public fields used on discovery cards. Booking is always handled by the existing venue route.
export async function publishedPartners(locals: App.Locals) {
  const spaces = await getAllSpaces(locals, "ko");
  return spaces
    .filter((s) => s.type === "partner" && s.kind === "rest")
    .map((s) => {
      const photos = s.photos
        .map((photo) => String(photo.sm || photo.src || ""))
        .filter((url) => /^\/(media|images)\//.test(url))
        .slice(0, 5);
      return {
        partner: true,
        live: true,
        slug: s.slug,
        name: s.name,
        region: sidoName(s.sido, "ko") || "기타",
        district: s.region,
        intro: s.tagline,
        max: s.capacityMax,
        themes: s.themes
          .map((k) => categories.indexOf(k))
          .filter((i) => i >= 0),
        sessions: s.sessions.map((item) => ({
          code: item.code,
          name: item.customName || "",
          minutes: item.durationMin,
          max: Math.min(item.maxPeople, s.capacityMax),
          base: item.basePeople,
          weekday: item.priceWeekday,
          extra: item.extraPersonPrice,
          pp: !!item.perPerson,
        })),
        photos,
      };
    });
}
