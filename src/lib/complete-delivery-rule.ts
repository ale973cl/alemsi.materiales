/**
 * Regla de entrega completa por cliente (aprobada por Alejandro, 2026-12-16).
 *
 * 1. Preparación: se prepara completo lo que pide cada cliente (instalación)
 *    de la campaña; nunca se reparte el stock entre clientes.
 * 2. Capacidad: si el stock o la camioneta no alcanzan, se preparan clientes
 *    completos y el resto queda pendiente entero.
 * 3. Ruta: no se confirma la carga de una ruta hasta que todos sus clientes
 *    estén completos.
 * 4. Excepción: en la preparación, parcial solo por un elemento puntual que no
 *    apareció, con motivo. En la entrega se puede entregar menos, siempre con
 *    motivo; lo no entregado queda como saldo pendiente.
 */

export const COMPLETE_RULE_MARKER = "PREPARACIÓN: CLIENTE COMPLETO";
export const PARTIAL_ONE_MARKER = "FALTANTE PUNTUAL";
export const MAX_SHORT_ITEMS = 1;

export type NeedLine = { material_id: string; pending: number };
export type PreparedLine = { material_id: string; quantity: number };

const units = (value: unknown) => Math.max(0, Math.floor(Number(value) || 0));

/**
 * Reglas 1 y 2: asigna sedes completas en el orden recibido.
 * Una sede recibe todo lo que pide solo si el stock libre lo cubre entero;
 * si no, queda en cero (pendiente entera) y el stock sigue libre para la siguiente.
 */
export function allocateWholeSites<S extends { survey_id: string; lines: NeedLine[] }>(
  sites: S[],
  availability: Map<string, number>,
): Record<string, PreparedLine[]> {
  const remaining = new Map(availability);
  const out: Record<string, PreparedLine[]> = {};
  for (const site of sites) {
    const needs = site.lines.map((l) => ({ material_id: l.material_id, quantity: units(l.pending) })).filter((l) => l.quantity > 0);
    const fits = needs.length > 0 && needs.every((l) => (remaining.get(l.material_id) || 0) >= l.quantity);
    out[site.survey_id] = fits ? needs : [];
    if (fits) for (const l of needs) remaining.set(l.material_id, (remaining.get(l.material_id) || 0) - l.quantity);
  }
  return out;
}

export type SiteCheck =
  | { kind: "empty" }
  | { kind: "complete" }
  | { kind: "partial-one"; material_id: string; missing: number }
  | { kind: "split"; shortMaterials: string[] };

/** Clasifica lo preparado para una sede contra lo que pide. */
export function classifySite(needs: NeedLine[], prepared: PreparedLine[]): SiteCheck {
  const byId = new Map(prepared.map((l) => [l.material_id, units(l.quantity)]));
  const open = needs.filter((l) => units(l.pending) > 0);
  const total = open.reduce((sum, l) => sum + (byId.get(l.material_id) || 0), 0);
  if (!open.length || total === 0) return { kind: "empty" };
  const short = open.filter((l) => (byId.get(l.material_id) || 0) < units(l.pending));
  if (!short.length) return { kind: "complete" };
  if (short.length <= MAX_SHORT_ITEMS) {
    const l = short[0];
    return { kind: "partial-one", material_id: l.material_id, missing: units(l.pending) - (byId.get(l.material_id) || 0) };
  }
  return { kind: "split", shortMaterials: short.map((l) => l.material_id) };
}

/** Mensaje en español cuando una sede no cumple la regla, o null si puede salir. */
export function preparationViolation(check: SiteCheck, reason: string | undefined, siteName = "esta instalación"): string | null {
  if (check.kind === "split")
    return `${siteName} debe salir completa o quedar pendiente entera: faltan ${check.shortMaterials.length} productos. Solo se permite una entrega parcial por un elemento puntual que no apareció.`;
  if (check.kind === "partial-one" && !String(reason || "").trim())
    return `${siteName} sale con un elemento faltante: registra el motivo del faltante antes de generar la guía.`;
  return null;
}

/**
 * Regla 4 en la entrega (ajuste del 2026-12-16, 22:51): la entrega no se impide.
 * Se puede entregar menos de lo que indica la guía, pero siempre con motivo;
 * lo no entregado queda como saldo pendiente de la guía (entrega parcial).
 * Devuelve un mensaje en español o null si la entrega es válida.
 */
export function deliveryViolation(
  lines: { pending: number; delivered: number }[],
  reason: string | undefined,
): string | null {
  const short = lines.filter((l) => units(l.delivered) < units(l.pending));
  if (!short.length) return null;
  if (String(reason || "").trim()) return null;
  const delivered = lines.reduce((sum, l) => sum + units(l.delivered), 0);
  if (delivered === 0) return "Si no se entrega nada, registra el motivo antes de confirmar.";
  return `Registra el motivo de lo no entregado (${short.length} ${short.length === 1 ? "producto" : "productos"} con diferencia). El saldo queda pendiente en la guía.`;
}

/**
 * Regla 3: revisa que cada parada de la ruta lleve a su cliente completo.
 * stops: por guía, lo que pide la sede en la campaña y lo cubierto por todas sus guías vigentes.
 */
export function routeIncompleteStops(
  stops: { name: string; needs: Map<string, number>; covered: Map<string, number>; partialAuthorized: boolean }[],
): string[] {
  const issues: string[] = [];
  for (const s of stops) {
    const short = [...s.needs].filter(([id, need]) => (s.covered.get(id) || 0) < need);
    if (!short.length) continue;
    if (short.length <= MAX_SHORT_ITEMS && s.partialAuthorized) continue;
    issues.push(`${s.name} (${short.length} ${short.length === 1 ? "producto incompleto" : "productos incompletos"})`);
  }
  return issues;
}

export function routeViolationMessage(issues: string[]): string | null {
  if (!issues.length) return null;
  return `No se puede confirmar la carga: ${issues.length === 1 ? "este cliente no está completo" : "estos clientes no están completos"}: ${issues.join(", ")}. Completa su preparación o saca la parada de la ruta.`;
}
