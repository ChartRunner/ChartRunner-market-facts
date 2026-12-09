import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./globals.css";

export const metadata: Metadata = {
  title: "market-facts · ChartRunner",
  description: "Funding across venues, hold costs, chain radar, token second opinion and practice capacity, every number with source and time. Data by CoinGecko API.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
