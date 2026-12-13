import { ICONS, ICON_PATHS, type IconName } from "@/config/icons";
import { cn } from "@/utils/cn";

interface IconProps {
  name: IconName;
  size?: number | string;
  className?: string;
}

export default function Icon({ name, size = "1.25em", className }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={cn("inline-block shrink-0 align-middle", className)}
    >
      <path d={ICON_PATHS[ICONS[name]]} />
    </svg>
  );
}
