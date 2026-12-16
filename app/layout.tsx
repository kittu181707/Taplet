import type { Metadata, Viewport } from "next";
import "@fontsource-variable/dm-sans";
import "./style.css";
import "./workspace.css";
import "./flow.css";
import "./library.css";
import "./launcher.css";
import "./window.css";

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#000000",
};

export const metadata: Metadata = {
  title: "Burn the Subscription",
  description:
    "Build a one-time tool from a public search, choose the results you want and take them with you.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
