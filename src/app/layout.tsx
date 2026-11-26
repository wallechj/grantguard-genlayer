import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GrantGuard — Verifiable Open-Source Grant Gatekeeper on GenLayer",
  description:
    "DAO grant milestone verification combining live GitHub REST API hard gates with GenLayer multi-validator rubric consensus.",
  icons: {
    icon: "/logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
