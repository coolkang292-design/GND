import type { MetadataRoute } from "next";
import { APP_LANDING_PATH } from "@/lib/domain/landing";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "GND — 친구 운동 챌린지",
    short_name: "GND",
    description:
      "땀짝과 함께하는 운동 출석 챌린지. NO EXCUSES. JUST RESULTS. — 오늘도 개노답 탈출하자.",
    id: "/",
    start_url: APP_LANDING_PATH,
    display: "standalone",
    orientation: "portrait",
    background_color: "#090A0C",
    theme_color: "#090A0C",
    lang: "ko",
    icons: [
      {
        src: "/icons/gnd-monogram-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/gnd-monogram-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/gnd-monogram-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
