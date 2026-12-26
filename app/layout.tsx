import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  icons: { icon: "/brand/robforum-glass-logo.png" },
  title: "RobForum — Roblox 玩家社区",
  description: "发现攻略、分享创作，与 Roblox 玩家一起玩出更多可能。",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
