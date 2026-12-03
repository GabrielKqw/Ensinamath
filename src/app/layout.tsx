import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { AppShell } from "@/components/shell/app-shell";
import { AccountSync } from "@/features/account/account-progress";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const description = "Pratique matemática com três questões por dia e resoluções comentadas. Prepare-se para o ENEM e outros vestibulares.";

export const metadata: Metadata = {
  title: { default: "EnsinaMath · Desafio diário de matemática", template: "%s · EnsinaMath" },
  description,
  openGraph: {
    title: "EnsinaMath · Desafio diário de matemática",
    description,
    siteName: "EnsinaMath",
    locale: "pt_BR",
    type: "website",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className={`${geistSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <AccountSync />
          <AppShell>{children}</AppShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
