#!/usr/bin/env node
/**
 * Prepara el proyecto para la verificación en 2 pasos (TOTP).
 *
 *   a) Habilita TOTP como segundo factor en el proyecto de Firebase
 *      (Identity Platform → multiFactorConfig).
 *   b) Marca emailVerified: true en las cuentas PERSONALES activas: excluye
 *      anónimas, deshabilitadas, cuentas sin perfil y las compartidas
 *      (usuarios.generico == true, pantalla_ce, mensajes_ce), que no pueden
 *      usar la verificación en 2 pasos.
 *      Firebase solo deja enrolar TOTP con el correo verificado, y la mayoría
 *      de las cuentas tiene un correo interno (@esdomed.local,
 *      @medico.esdomed.local, @enfermeria.esdomed.local, @isbm.local) que no
 *      recibe mensajes: el administrador responde por ellas.
 *
 * REQUISITO PREVIO: Identity Platform activado en la consola de Firebase
 * (Authentication → Configuración → "Actualizar a Identity Platform"). Sin
 * eso, el paso a) falla y TOTP no está disponible.
 *
 * Requiere service-account.json en la raíz.
 *
 * Uso:
 *   node scripts/preparar-2fa.mjs --dry-run   # solo muestra qué haría
 *   node scripts/preparar-2fa.mjs             # aplica a) y b)
 *   node scripts/preparar-2fa.mjs --solo-config      # solo a)
 *   node scripts/preparar-2fa.mjs --solo-verificados # solo b)
 */

import { readFileSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const KEY_PATH = resolve(ROOT, "service-account.json");

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const SOLO_CONFIG = args.includes("--solo-config");
const SOLO_VERIFICADOS = args.includes("--solo-verificados");

// Intervalos de 30 s aceptados antes y después del actual: tolera relojes de
// celular desajustados hasta ~2.5 minutos.
const INTERVALOS_ADYACENTES = 5;

async function main() {
  if (!existsSync(KEY_PATH)) {
    console.error("\n❌ Falta service-account.json en la raíz.\n");
    process.exit(1);
  }

  const { initializeApp, cert } = await import("firebase-admin/app");
  const { getAuth } = await import("firebase-admin/auth");
  const { getFirestore } = await import("firebase-admin/firestore");

  initializeApp({ credential: cert(JSON.parse(readFileSync(KEY_PATH, "utf8"))) });
  const authAdmin = getAuth();

  console.log(DRY_RUN ? "\n🔎 MODO PRUEBA (--dry-run): no se escribe nada.\n" : "\n✍️  Aplicando cambios.\n");

  // ── a) TOTP en el proyecto ────────────────────────────────────────────────
  if (!SOLO_VERIFICADOS) {
    const pcm = authAdmin.projectConfigManager();
    try {
      const actual = await pcm.getProjectConfig();
      const totp = actual.multiFactorConfig?.providerConfigs?.find((p) => p.totpProviderConfig);
      console.log(`a) TOTP hoy: ${totp ? `${totp.state} (intervalos ${totp.totpProviderConfig?.adjacentIntervals})` : "no configurado"}`);
    } catch (err) {
      console.log(`a) No se pudo leer la configuración actual (${err?.code ?? err?.message}). ¿Está activado Identity Platform?`);
    }
    const nueva = {
      multiFactorConfig: {
        providerConfigs: [{ state: "ENABLED", totpProviderConfig: { adjacentIntervals: INTERVALOS_ADYACENTES } }],
      },
    };
    if (DRY_RUN) {
      console.log(`   Se aplicaría: ${JSON.stringify(nueva)}`);
    } else {
      await pcm.updateProjectConfig(nueva);
      console.log("   ✅ TOTP habilitado.");
    }
  }

  // ── b) Correos verificados ────────────────────────────────────────────────
  if (!SOLO_CONFIG) {
    // Perfiles: para saber cuáles son cuentas compartidas (ver puedeUsar2FA()).
    const perfiles = new Map((await getFirestore().collection("usuarios").get()).docs.map((d) => [d.id, d.data()]));
    const ROLES_COMPARTIDOS = new Set(["pantalla_ce", "mensajes_ce"]);
    const pendientes = [];
    let total = 0, anonimas = 0, deshabilitadas = 0, yaVerificadas = 0, sinCorreo = 0, sinPerfil = 0, compartidas = 0;
    let pageToken;
    do {
      const res = await authAdmin.listUsers(1000, pageToken);
      for (const u of res.users) {
        total++;
        if (u.providerData.length === 0 && !u.email) { anonimas++; continue; }
        if (!u.email) { sinCorreo++; continue; }
        if (u.disabled) { deshabilitadas++; continue; }
        if (u.emailVerified) { yaVerificadas++; continue; }
        const perfil = perfiles.get(u.uid);
        if (!perfil) { sinPerfil++; continue; }
        if (perfil.generico === true || ROLES_COMPARTIDOS.has(perfil.role)) { compartidas++; continue; }
        pendientes.push(u);
      }
      pageToken = res.pageToken;
    } while (pageToken);

    console.log(`\nb) Cuentas en Auth: ${total}`);
    console.log(`   anónimas: ${anonimas} · sin correo: ${sinCorreo} · deshabilitadas (bajas/pendientes): ${deshabilitadas} · ya verificadas: ${yaVerificadas}`);
    console.log(`   compartidas (genéricas, pantalla, speaker): ${compartidas} · sin perfil en usuarios: ${sinPerfil}`);
    console.log(`   personales por marcar emailVerified: ${pendientes.length}`);
    for (const u of pendientes.slice(0, 15)) console.log(`     - ${u.email}`);
    if (pendientes.length > 15) console.log(`     … y ${pendientes.length - 15} más`);

    if (!DRY_RUN) {
      let hechos = 0;
      for (const u of pendientes) {
        await authAdmin.updateUser(u.uid, { emailVerified: true });
        hechos++;
        // Cuota de la API de administración: unas 10 escrituras por segundo.
        if (hechos % 10 === 0) await new Promise((r) => setTimeout(r, 1100));
      }
      console.log(`   ✅ ${hechos} cuentas marcadas como verificadas.`);
    }
  }

  console.log("");
}

main().catch((err) => {
  console.error("\n❌", err?.message ?? err);
  process.exit(1);
});
