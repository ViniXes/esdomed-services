import { Suspense } from "react";
import { SolicitarUsuarioSis } from "@/components/sis/SolicitarUsuarioSis";

export default function SolicitudUsuarioSisPage() {
  return <Suspense fallback={null}><SolicitarUsuarioSis /></Suspense>;
}
