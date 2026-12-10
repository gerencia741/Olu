import Link from 'next/link';

/** Lo que se muestra en vez de una función que el plan no incluye. */
export function FueraDelPlan({ funcion, plan, puedePagar }: { funcion: string; plan: string; puedePagar: boolean }) {
  return (
    <div className="panel fuera-del-plan">
      <p>
        <strong>{funcion}</strong> no vienen en el plan {plan}.
      </p>
      {puedePagar ? (
        <Link href="/suscripcion" className="boton">
          Ver planes
        </Link>
      ) : (
        <p className="tenue">Pídele a quien administra la cuenta que cambie de plan.</p>
      )}
    </div>
  );
}
