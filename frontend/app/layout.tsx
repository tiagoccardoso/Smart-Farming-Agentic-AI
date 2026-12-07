import "./globals.css";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/newsreader";
import type { Metadata } from "next";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { NotificationProvider } from "../components/notifications/NotificationProvider";
import NotificationSummary from "../components/notifications/NotificationSummary";

function getPublicSiteUrl() {
  const fallbackUrl = "https://www.plantasa.com.br";
  const rawUrl = process.env.NEXT_PUBLIC_SITE_URL || fallbackUrl;
  const urlWithProtocol = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;

  try {
    return new URL(urlWithProtocol).origin;
  } catch {
    return fallbackUrl;
  }
}

const siteUrl = getPublicSiteUrl();
const siteName = "PlantaSa";
const siteTitle = "PlantaSa | Orientação para a saúde vegetal";
const siteDescription =
  "Envie fotos e sintomas para receber uma avaliação inicial por IA, acompanhar seu caso e solicitar consultoria agronômica quando necessário.";
const socialImagePath = "/images/plantasa-social-preview.png";
const socialImageUrl = new URL(socialImagePath, siteUrl).toString();
const socialImageAlt =
  "Folha de soja em um campo ao amanhecer, em imagem editorial de apoio do PlantaSa.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: siteName,
  title: {
    default: siteTitle,
    template: `%s | ${siteName}`,
  },
  description: siteDescription,
  alternates: {
    canonical: siteUrl,
  },
  icons: {
    icon: [{ url: "/images/plantasa-icon.png", sizes: "512x512", type: "image/png" }],
    apple: [{ url: "/images/plantasa-icon.png", sizes: "512x512", type: "image/png" }],
  },
  openGraph: {
    title: siteTitle,
    description: siteDescription,
    url: siteUrl,
    siteName,
    locale: "pt_BR",
    type: "website",
    images: [
      {
        url: socialImageUrl,
        width: 1734,
        height: 907,
        alt: socialImageAlt,
        type: "image/png",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: siteTitle,
    description: siteDescription,
    images: [
      {
        url: socialImageUrl,
        alt: socialImageAlt,
      },
    ],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>
        <NotificationProvider>
          <a className="skip-link" href="#conteudo">Pular para o conteúdo</a>
          <Navbar />
          <NotificationSummary />
          <main id="conteudo" className="min-h-screen">{children}</main>
          <Footer />
        </NotificationProvider>
      </body>
    </html>
  );
}
