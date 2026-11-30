import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { Inter } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { ServiciosProvider } from "@/contexts/ServiciosContext";
import { TerminosGate } from "@/components/TerminosGate";
import { SegundoFactorGate } from "@/components/SegundoFactorGate";
import { PwaRegister } from "@/components/PwaRegister";
import { SincronizacionSisProvider } from "@/contexts/SincronizacionSisContext";

const geistSans = Geist({ variable: "--font-sans", subsets: ["latin"] });

// Tipografía de la identidad institucional HNES: Inter para toda la interfaz
// (títulos, cuerpo y cintillos — el tracking amplio de las clases uppercase da
// el aire de versalitas sin necesitar una condensada). La paleta original
// proponía Barlow; quedó solo para los oficios impresos en Word. La variable
// es agnóstica (--font-ui): cambiar de fuente es tocar solo esta línea. El
// tema .tema-hnes va en el <body> para que TODAS las áreas hereden —
// incluidos los portales (DateField) montados directo en body.
const fontUi = Inter({ variable: "--font-ui", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ESDOMED Services",
  description: "Portal de gestión operativa — Estadística y Documentos Médicos",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ESDOMED",
  },
  // Evita que iOS convierta expedientes/números en tablas en enlaces de
  // llamada/dirección (los detecta como teléfono al ser secuencias numéricas).
  formatDetection: {
    telephone: false,
    address: false,
    email: false,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#1c2834" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${geistSans.variable} h-full antialiased`}>
      <head>
        {/* Aplica el tema oscuro antes del primer render solo si el usuario lo
            eligió antes (evita parpadeo). El tema por defecto es el claro. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem('theme')==='dark'){document.documentElement.classList.add('dark')}}catch(e){}`,
          }}
        />
      </head>
      <body className={`tema-hnes ${fontUi.variable} min-h-full flex flex-col bg-slate-50 dark:bg-[var(--color-institutional-dark)] text-slate-900 dark:text-slate-100`}>
        <ThemeProvider>
          <AuthProvider>
            <SincronizacionSisProvider>
              <ServiciosProvider>{children}</ServiciosProvider>
            </SincronizacionSisProvider>
            <TerminosGate />
            <SegundoFactorGate />
          </AuthProvider>
        </ThemeProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
