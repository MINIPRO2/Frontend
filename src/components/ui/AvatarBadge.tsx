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
  if (isAvatarUrl(avatar)) {
    return (
      <img
        src={avatar!.trim()}
        alt=""
        referrerPolicy="no-referrer"
        className="size-full rounded-[inherit] object-cover"
      />
    );
  }
  return <>{avatar?.trim() || fallback}</>;
}
