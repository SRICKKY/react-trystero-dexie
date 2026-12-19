import { useId } from "react";
import styles from "./SketchFlowLoader.module.css";

export function SketchFlowLoader({ label = "Loading" }: { label?: string }) {
  const id = useId().replaceAll(":", "");
  const backgroundGradientId = `sketchflow-loader-bg-${id}`;
  const glowGradientId = `sketchflow-loader-glow-${id}`;
  const barClipId = `sketchflow-loader-bar-${id}`;

  return (
    <div className={styles.loader} role="status" aria-label={label}>
      <svg
        className={styles.logo}
        viewBox="60 60 936 936"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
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
          <radialGradient id={glowGradientId} cx="0.3" cy="0.27" r="0.3">
            <stop offset="0" stopColor="#fff" stopOpacity=".22" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <clipPath id={barClipId}>
            <rect x="242" y="714" width="504" height="52" rx="26" />
          </clipPath>
        </defs>

        <rect
          x="88"
          y="88"
          width="880"
          height="880"
          rx="215"
          fill={`url(#${backgroundGradientId})`}
        />
        <rect
          x="88"
          y="88"
          width="880"
          height="880"
          rx="215"
          fill={`url(#${glowGradientId})`}
        />
        <rect x="242" y="714" width="504" height="52" rx="26" fill="#084a45" />
        <g clipPath={`url(#${barClipId})`}>
          <rect
            className={styles.barFill}
            x="242"
            y="714"
            width="504"
            height="52"
            fill="#2fd1bd"
          />
        </g>
        <path
          className={styles.line}
          pathLength="1"
          fill="none"
          stroke="#fff"
          strokeWidth="72"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M267 651 C 330 555, 395 445, 452 400 C 495 366, 545 364, 595 398 C 640 430, 668 470, 706 471 C 752 472, 812 420, 838 371"
        />
      </svg>
    </div>
  );
}
