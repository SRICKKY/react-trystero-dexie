import { ImgHTMLAttributes } from "react";

export default function Image({ unoptimized, fill, priority, ...props }: ImgHTMLAttributes<HTMLImageElement> & {
  unoptimized?: boolean; fill?: boolean; priority?: boolean;
}) {
  return <img {...props} alt={props.alt ?? ""} style={{ ...(fill ? { position: "absolute", inset: 0, width: "100%", height: "100%" } : {}), ...props.style }} />;
}
