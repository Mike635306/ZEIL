import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Forma — твой личный ритм",
  description: "Личное пространство для тренировок, прогресса и восстановления.",
  applicationName: "Forma",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: { url: "/forma-icon.svg", type: "image/svg+xml" },
  },
  appleWebApp: {
    capable: true,
    title: "Forma",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0a0b0c",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
