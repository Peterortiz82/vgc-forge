import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VGC Forge · Build around your favorites",
  description: "An explainable competitive Pokémon team-building assistant.",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
