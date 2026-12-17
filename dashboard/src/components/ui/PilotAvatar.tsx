import { useEffect, useState } from "react";
import { cn } from "../../lib/cn";
import { getInitials } from "../../lib/format";

type AvatarSize = "xs" | "sm" | "md" | "lg" | "xl";

interface PilotAvatarProps {
  src?: string | null;
  name: string;
  size?: AvatarSize;
  className?: string;
  crossOrigin?: "anonymous" | "use-credentials";
}

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: "size-6 text-[10px]",
  sm: "size-8 text-xs",
  md: "size-9 text-xs",
  lg: "size-11 text-sm",
  xl: "size-14 text-base",
};

export function PilotAvatar({
  src,
  name,
  size = "md",
  className,
  crossOrigin,
}: PilotAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const showImage = Boolean(src && src.trim().length > 0 && !failed);

  return (
    <div
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-muted)] font-display font-semibold text-[var(--text-secondary)] select-none",
        SIZE_CLASSES[size],
        className
      )}
    >
      {showImage ? (
        <img
          src={src!}
          alt={name}
          crossOrigin={crossOrigin}
          loading="lazy"
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <span>{getInitials(name)}</span>
      )}
    </div>
  );
}
