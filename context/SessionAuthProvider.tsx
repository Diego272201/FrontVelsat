"use client";

import { SessionProvider } from "next-auth/react";

interface Props {
  children: React.ReactNode;
}

const SessionAuthProvider = ({ children }: Props) => {
  // Sin consultar /api/auth/session cada vez que la pestaña vuelve a estar visible:
  // para reducir solicitudes en Vercel. Las posiciones se actualizan por su cuenta.
  return <SessionProvider refetchOnWindowFocus={false}>{children}</SessionProvider>;
};
export default SessionAuthProvider;
