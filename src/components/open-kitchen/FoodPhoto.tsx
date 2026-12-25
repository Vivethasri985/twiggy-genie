import Image from "next/image";
import { useState } from "react";
import { category, foods } from "@/lib/ui/food-category";
export function FoodPhoto({ name, first }: { name: string; first: boolean }) {
  const [failed, set] = useState(false);
  const food = category(name);
  return (
    <div className="food">
      {food && !failed ? (
        <>
          <picture>
            <source
              media="(max-width:767px)"
              srcSet={
                "/food/" +
                food +
                "-wide-640.webp 640w, /food/" +
                food +
                "-wide-1280.webp 1280w"
              }
              sizes="92vw"
            />
            <Image
              loader={({ width }) =>
                "/food/" + food + "-" + (width <= 640 ? 640 : 1280) + ".webp"
              }
              fill
              sizes="(max-width:767px) 92vw, 28vw"
              src={"/food/" + food + "-640.webp"}
              fetchPriority={first ? "high" : "auto"}
              loading={first ? "eager" : "lazy"}
              alt={"Representative photo of " + foods[food]}
              onError={() => set(true)}
            />
          </picture>
          <span>Representative photo</span>
        </>
      ) : (
        <svg
          viewBox="0 0 220 160"
          role="img"
          aria-label={name + " illustration"}
        >
          <g
            stroke="var(--forest)"
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          >
            <ellipse cx="110" cy="122" rx="85" ry="13" fill="var(--cream)" />
            <path
              d="M45 76Q110 62 175 76Q166 128 110 124Q54 124 45 76Z"
              fill="var(--burnt)"
            />
            <path d="M45 76Q110 88 175 76M89 58q-12-12 0-24m21 24q-14-17 0-40m21 40q-12-12 0-24" />
          </g>
        </svg>
      )}
    </div>
  );
}
