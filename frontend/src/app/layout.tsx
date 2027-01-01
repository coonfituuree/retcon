import type { Metadata } from "next";
import { Providers } from "./providers";
import "@fontsource-variable/manrope";
import "@/shared/styles";

export const metadata: Metadata = {
  title: "Retcon — учёт оборотной тары",
  description: "Учёт тары, поставок и возвратов для поставщиков и магазинов.",
  referrer: "no-referrer",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
