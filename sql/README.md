# Esquema y políticas

Las reglas de acceso (RLS) están en `seguridad.sql` y `prestamos.sql`, verificadas el 2026-12-25:
todas las tablas de la app tienen RLS activo y cada usuario solo alcanza sus filas.

El **registro de usuarios está cerrado** (Authentication → Sign In / Providers). El acceso es por
invitación; la clave publicable está en el cliente, así que no se debe volver a abrir.

El proyecto de Supabase se comparte con otra app (`inv_journal`, `portfolio_*`).

## Pendiente

Las columnas y restricciones de las tablas aún no están versionadas, así que la base no se puede
reconstruir desde cero. Se exportan con:

```
supabase db dump --schema public -f sql/esquema.sql
```

## Archivos

- `seguridad.sql` — reglas de acceso por usuario.
- `limpiar-titulos-suscripciones.sql` — script puntual, ya aplicado.
- `configuracion-usuario.sql` — columnas de configuración por usuario (cuentas, día de inicio del mes, pagos fijos). Requerido por la app.
