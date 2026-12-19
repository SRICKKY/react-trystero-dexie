import { useId } from "react";
import styles from "./SketchFlowInlineLoader.module.css";

export function SketchFlowInlineLoader({
  size = 24,
  label = "Loading",
  decorative = false,
}: {
  size?: number;
  label?: string;
  decorative?: boolean;
}) {
  const id = useId().replaceAll(":", "");
  const backgroundGradientId = `sketchflow-inline-bg-${id}`;
  const barClipId = `sketchflow-inline-bar-${id}`;
  const curveId = `sketchflow-inline-curve-${id}`;

  return (
    <span
      className={styles.inline}
      role={decorative ? undefined : "status"}
      aria-label={decorative ? undefined : label}
      aria-live={decorative ? undefined : "polite"}
      aria-hidden={decorative || undefined}
    >
      <svg
        viewBox="60 60 936 936"
        width={size}
        height={size}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient
            id={backgroundGradientId}
            x1="0.05"
            y1="0.05"
            x2="0.95"
            y2="0.95"
          >
            <stop offset="0" stopColor="#27c2b0" />
            <stop offset="0.55" stopColor="#0e7c72" />
            <stop offset="1" stopColor="#084a45" />
          </linearGradient>
          <clipPath id={barClipId}>
            <rect x="242" y="714" width="504" height="52" rx="26" />
          </clipPath>
          <path
            id={curveId}
            d="M267 651 C 330 555, 395 445, 452 400 C 495 366, 545 364, 595 398 C 640 430, 668 470, 706 471 C 752 472, 812 420, 838 371"
          />
        </defs>
        <rect
          className={styles.tile}
          x="88"
          y="88"
          width="880"
          height="880"
          rx="215"
          fill={`url(#${backgroundGradientId})`}
        />
        <rect x="242" y="714" width="504" height="52" rx="26" fill="#084a45" />
        <g clipPath={`url(#${barClipId})`}>
          <rect
            className={styles.slide}
            x="242"
            y="714"
            width="200"
            height="52"
            rx="26"
            fill="#2fd1bd"
          />
        </g>
        <g
          fill="none"
          stroke="#fff"
          strokeWidth="72"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <use href={`#${curveId}`} className={styles.base} pathLength="1" />
          <path
            className={styles.flow}
            pathLength="1"
            d="M267 651 C 330 555, 395 445, 452 400 C 495 366, 545 364, 595 398 C 640 430, 668 470, 706 471 C 752 472, 812 420, 838 371"
          />
        </g>
      </svg>
    </span>
  );
}
