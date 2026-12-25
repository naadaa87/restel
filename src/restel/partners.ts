import { getAllSpaces } from "@/lib/spaces";
import { sidoName } from "@/lib/platform";

const categories = ["rest", "refresh", "meditation", "healing"];
// Send only the public fields used on discovery cards. Booking is always handled by the existing venue route.
export async function publishedPartners(locals: App.Locals) {
  const spaces = await getAllSpaces(locals, "ko");
  return spaces
    .filter((s) => s.type === "partner" && s.kind === "rest")
    .map((s) => {
      const photo = String(s.photos[0]?.sm || s.photos[0]?.src || "");
      return {
        partner: true,
        live: true,
        slug: s.slug,
        name: s.name,
        region: sidoName(s.sido, "ko") || "기타",
        intro: s.tagline,
        max: s.capacityMax,
        themes: s.themes
          .map((k) => categories.indexOf(k))
          .filter((i) => i >= 0),
        sessions: s.sessions.map((x) => [x.durationMin, x.maxPeople]),
        photo: /^\/(?:media|images)\//.test(photo) ? photo : "",
      };
    });
}
