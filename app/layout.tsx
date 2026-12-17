import type { Metadata, Viewport } from "next";
import { PlaneCursor } from "./plane-cursor";
import { product, tagline } from "./identity";
import "@fontsource-variable/dm-sans";
import "./style.css";
import "./workspace.css";
import "./flow.css";
import "./library.css";
import "./launcher.css";
import "./window.css";
import "./studio.css";
import "./dashboard.css";

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#fcfaf4",
};

export const metadata: Metadata = {
  title: `${product} — ${tagline}`,
  applicationName: product,
  description:
    "Describe a task to build an interactive app. Use it once, save it, or run it again with different inputs.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        {children}
        <PlaneCursor />
      </body>
    </html>
  );
}
