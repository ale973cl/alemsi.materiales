/**
 * Regla de entrega por cliente (Alejandro, 2026-12-16; ajuste final 22:52).
 *
 * 1. Preparación: lo preferido es preparar completo lo que pide cada cliente
 *    (instalación); la propuesta automática nunca reparte stock entre clientes.
 * 2. Capacidad: si el stock o la camioneta no alcanzan, la propuesta deja
 *    clientes completos y el resto pendiente entero.
 * 3. Parcial válido: preparar o entregar menos no se bloquea, pero siempre con
 *    motivo registrado. Lo que no sale queda como saldo pendiente coherente:
 *    el inventario descuenta una sola vez lo entregado y ni la sede ni la
 *    campaña quedan completas mientras ese saldo siga abierto.
 * 4. Ruta: no se confirma la carga con un cliente incompleto sin motivo.
 */

export const COMPLETE_RULE_MARKER = "PREPARACIÓN: CLIENTE COMPLETO";
export const PARTIAL_MARKER = "PARCIAL CON MOTIVO";
/** Marca anterior (regla de un solo elemento); se sigue aceptando en guías antiguas. */
export const PARTIAL_ONE_MARKER = "FALTANTE PUNTUAL";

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
  | { kind: "partial"; short: { material_id: string; missing: number }[] };

/** Clasifica lo preparado para una sede contra lo que pide. */
export function classifySite(needs: NeedLine[], prepared: PreparedLine[]): SiteCheck {
  const byId = new Map(prepared.map((l) => [l.material_id, units(l.quantity)]));
  const open = needs.filter((l) => units(l.pending) > 0);
  const total = open.reduce((sum, l) => sum + (byId.get(l.material_id) || 0), 0);
  if (!open.length || total === 0) return { kind: "empty" };
  const short = open
    .filter((l) => (byId.get(l.material_id) || 0) < units(l.pending))
    .map((l) => ({ material_id: l.material_id, missing: units(l.pending) - (byId.get(l.material_id) || 0) }));
  return short.length ? { kind: "partial", short } : { kind: "complete" };
}

/** Mensaje en español cuando una sede no puede salir así, o null si puede salir. */
export function preparationViolation(check: SiteCheck, reason: string | undefined, siteName = "esta instalación"): string | null {
  if (check.kind !== "partial" || String(reason || "").trim()) return null;
  const n = check.short.length;
  return `${siteName} no sale completa (${n} ${n === 1 ? "producto" : "productos"} con faltante). Registra el motivo para enviar lo preparado; el resto queda como saldo pendiente.`;
}

/** Marca que va en las observaciones de la guía según cómo salió la sede. */
export function completenessNote(check: SiteCheck, reason: string | undefined): string {
  return check.kind === "partial" ? `${PARTIAL_MARKER}: ${String(reason || "").trim()}` : COMPLETE_RULE_MARKER;
}

export function hasPartialReason(observations: unknown): boolean {
  const text = String(observations || "");
  return text.includes(PARTIAL_MARKER) || text.includes(PARTIAL_ONE_MARKER);
}

/**
 * Saldo de una sede en la campaña: lo pedido contra lo cubierto por sus guías.
 * La sede está completa solo cuando no queda ningún saldo.
 */
export function siteBalance(needs: Map<string, number>, covered: Map<string, number>) {
  const pending = new Map<string, number>();
  for (const [id, need] of needs) {
    const left = units(need) - Math.min(units(need), units(covered.get(id)));
    if (left > 0) pending.set(id, left);
  }
  const pendingUnits = [...pending.values()].reduce((a, b) => a + b, 0);
  return { pending, pendingUnits, complete: pendingUnits === 0 };
}

/**
 * Regla 3 en la entrega: la entrega no se impide.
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
 * Regla 4: cada parada de la ruta lleva a su cliente completo, o un parcial
 * con motivo registrado en alguna de sus guías.
 */
export function routeIncompleteStops(
  stops: { name: string; needs: Map<string, number>; covered: Map<string, number>; partialAuthorized: boolean }[],
): string[] {
  const issues: string[] = [];
  for (const s of stops) {
    const { pending, complete } = siteBalance(s.needs, s.covered);
    if (complete || s.partialAuthorized) continue;
    issues.push(`${s.name} (${pending.size} ${pending.size === 1 ? "producto incompleto" : "productos incompletos"})`);
  }
  return issues;
}

export function routeViolationMessage(issues: string[]): string | null {
  if (!issues.length) return null;
  return `No se puede confirmar la carga: ${issues.length === 1 ? "este cliente no está completo" : "estos clientes no están completos"}: ${issues.join(", ")}. Complétalo, registra el motivo del parcial al preparar o saca la parada de la ruta.`;
}
