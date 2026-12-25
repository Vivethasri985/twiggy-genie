export function GenieMascot({
  size = 56,
  mood = "idle",
}: {
  size?: number;
  mood?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      className={"mascot " + mood}
      aria-hidden="true"
      viewBox="0 0 120 120"
      fill="var(--forest)"
      stroke="var(--forest)"
      strokeWidth="3.4"
      strokeLinecap="round"
    >
      <ellipse cx="60" cy="111" rx="36" ry="5" opacity=".1" />
      <g className="lid">
        <circle cx="60" cy="19" r="8" fill="var(--turmeric)" />
        <path d="M16 86C16 7 104 7 104 86Z" fill="var(--burnt)" />
        <path d="M31 60Q37 42 55 36" stroke="#ffb894" fill="none" />
        <g className="eyes">
          <ellipse cx="47" cy="63" rx="3" ry="5" />
          <ellipse cx="73" cy="63" rx="3" ry="5" />
        </g>
        <path
          d={
            mood === "guardrail"
              ? "M51 78Q60 70 69 78M40 53l10 -4m20 0 10 4"
              : mood === "thinking"
                ? "M58 74v2"
                : "M50 74Q60 83 70 74"
          }
          fill="none"
        />
      </g>
      <rect x="10" y="85" width="100" height="13" rx="7" fill="var(--cream)" />
      {mood === "guardrail" && (
        <g>
          <path
            fill="var(--cardamom)"
            d="M82 73l14-6 14 6v12q0 9-14 17-14-8-14-17Z"
          />
          <path stroke="white" fill="none" d="M89 84l5 5 9-11" />
        </g>
      )}
      {mood === "listening" && (
        <path
          className="waves"
          stroke="var(--burnt)"
          d="M10 50q-8 9 0 18m100-18q8 9 0 18"
          fill="none"
        />
      )}
      {mood === "success" && (
        <g className="stars" stroke="none" fill="var(--turmeric)">
          <circle cx="100" cy="19" r="6" />
          <circle cx="112" cy="36" r="3" />
          <circle cx="15" cy="33" r="5" />
        </g>
      )}
      {mood === "tracking" && (
        <g>
          <circle cx="96" cy="84" r="15" fill="white" />
          <path className="hand" stroke="var(--burnt)" d="M96 84v-10" />
        </g>
      )}
    </svg>
  );
}
