import { exigirPermiso, puede } from '@/lib/contexto.ts';
import { FueraDelPlan } from '@/componentes/FueraDelPlan.tsx';
import { modulosDeEmpresa } from '@/lib/datos/configuracion.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { PERMISOS, type Permiso } from '@/nucleo/permisos.ts';
import { guardarModulos } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function ConfigModulos() {
  const ctx = await exigirPermiso('CONFIGURAR');
  const modulos = modulosDeEmpresa(ctx);
  if (!ctx.suscripcion.plan.modulos) {
    return <FueraDelPlan funcion="Los módulos por industria" plan={ctx.suscripcion.plan.nombre} puedePagar={puede(ctx, 'FACTURACION')} />;
  }

  return (
    <>
      <p className="tenue">
        Piezas propias de una industria. Al apagar un módulo sus datos no se borran: solo dejan de verse hasta que se
        vuelva a encender.
      </p>
      <Formulario accion={guardarModulos}>
        <ul className="modulos">
          {modulos.map((m) => (
            <li key={m.clave} className="panel">
              <label className="opcion">
                <input type="checkbox" name="modulos" value={m.clave} defaultChecked={m.encendido} />
                <strong>{m.nombre}</strong>
              </label>
              <p>{m.descripcion}</p>
              {m.permisos.length > 0 && (
                <p className="tenue">
                  Agrega el permiso «{m.permisos.map((p) => PERMISOS[p as Permiso].split(':')[0]).join('», «')}» a los
                  roles. Quien lo encienda lo recibe en su propio rol.
                </p>
              )}
            </li>
          ))}
        </ul>
      </Formulario>
    </>
  );
}
