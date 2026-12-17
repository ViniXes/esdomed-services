import { EntregarCertificaciones } from "@/components/certificacionesRnpn/EntregarCertificaciones";

// `?corregir=<id>` abre esa certificación para corregirla o volver a entregarla.
export default async function EntregarCertificacionesPage({ searchParams }: {
  searchParams: Promise<{ corregir?: string | string[] }>;
}) {
  const { corregir } = await searchParams;
  const id = typeof corregir === "string" ? corregir : "";
  return <EntregarCertificaciones key={id} corregir={id} />;
}
