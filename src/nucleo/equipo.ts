/** La persona y todos los que cuelgan de ella, en cualquier nivel. */
export function equipoDe(miembros: { id: string; supervisorId: string | null }[], raizId: string): Set<string> {
  const ids = new Set([raizId]);
  let crecio = true;
  while (crecio) {
    crecio = false;
    for (const m of miembros) {
      if (m.supervisorId && ids.has(m.supervisorId) && !ids.has(m.id)) {
        ids.add(m.id);
        crecio = true;
      }
    }
  }
  return ids;
}
