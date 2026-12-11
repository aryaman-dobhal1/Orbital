import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Experience } from "@/components/shell/experience";
import "./globals.css";

// One family throughout. Archivo's width axis does the work a second typeface would: expanded for the
// wordmark and titles, normal for interface text, tabular figures for every number.
// Self-hosted (OFL, see fonts/OFL.txt) so builds never wait on a font download: the variable
// Latin subset from Google Fonts, with both axes (weight 100–900, width 62–125%).
const archivo = localFont({
  src: "./fonts/archivo-latin-var.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  style: "normal",
  display: "swap",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
});

export const metadata: Metadata = {
  title: { default: "Orbital: everything in orbit around Earth", template: "%s · Orbital" },
  description:
    "Every tracked object around Earth on an interactive 3D globe: real CelesTrak orbital elements propagated with SGP4, the ISS up close, pass predictions for your city, the debris field, close approaches and sixty years of spaceflight.",
  applicationName: "Orbital",
};

export const viewport: Viewport = {
  themeColor: "#03050A",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={archivo.variable} suppressHydrationWarning>
      <body>
        <Experience>{children}</Experience>
      </body>
    </html>
  );
}
