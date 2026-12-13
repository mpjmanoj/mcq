import type { Metadata } from "next";
import { Anton, Gabarito, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const poster = Anton({ weight: "400", subsets: ["latin"], variable: "--font-poster", display: "swap" });
const round = Gabarito({ subsets: ["latin"], weight: ["600", "800", "900"], variable: "--font-round", display: "swap" });

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Crab Shack — Model Examination & Quiz Arena",
  description: "Crab Shack training program, mud crab examination, and real-time interactive quiz arena.",
  icons: {
    icon: "/logo.png",
    shortcut: "/logo.png",
    apple: "/logo.png",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${poster.variable} ${round.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
