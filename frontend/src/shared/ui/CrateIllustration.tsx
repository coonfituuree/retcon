import Image from "next/image";

export function CrateIllustration({ className }: { className?: string }) {
  return (
    <Image
      src="/retcon-crates.svg"
      className={className}
      width={620}
      height={560}
      unoptimized
      loading="eager"
      alt=""
    />
  );
}
