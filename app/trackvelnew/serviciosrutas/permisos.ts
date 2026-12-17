'use client';

import { useSession } from 'next-auth/react';

// Usuarios de solo visualización en Servicios Rutas (sin editar, programar ni administrar).
// Si crecen, esto pasa a una tabla de roles.
const USUARIOS_SOLO_LECTURA = ['rep'];

export function useSoloLectura(): boolean {
  const { data: session } = useSession();
  const username = String(session?.user?.username ?? '').trim().toLowerCase();
  return USUARIOS_SOLO_LECTURA.includes(username);
}
