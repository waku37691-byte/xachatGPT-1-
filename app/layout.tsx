import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "XA COMMUNITY",
  description: "minefun.ioで活動するグループ XA のコミュニティ",
  applicationName: "XA COMMUNITY",
  icons: { icon: "/xa-logo.webp" }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ja"><body>{children}</body></html>;
}