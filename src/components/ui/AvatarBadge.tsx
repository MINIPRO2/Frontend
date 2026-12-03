import { useEffect, useState } from "react";

export function isAvatarUrl(value?: string | null): boolean {
  return Boolean(value && /^https?:\/\//i.test(value.trim()));
}

export function AvatarBadgeContent({
  avatar,
  fallback,
}: {
  avatar?: string | null;
  fallback: string;
}) {
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    setImageError(false);
  }, [avatar]);

  if (isAvatarUrl(avatar) && !imageError) {
    return (
      <img
        src={avatar!.trim()}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setImageError(true)}
        className="size-full rounded-[inherit] object-cover"
      />
    );
  }

  const textAvatar = isAvatarUrl(avatar) ? "" : avatar?.trim() || "";
  return <>{textAvatar || fallback}</>;
}
