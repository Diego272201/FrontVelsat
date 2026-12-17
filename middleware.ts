import { withAuth } from "next-auth/middleware";
import { NextResponse } from "next/server";

export default withAuth(
  function middleware(req) {
    if (req.nextUrl.pathname === "/trackvelnew/seguimientounidad") {
      return NextResponse.next();
    }

    // Usuario "rep": solo puede usar serviciosrutas y sus reportes
    const username = String((req.nextauth?.token as any)?.username ?? '').trim().toLowerCase();
    const base = '/trackvelnew/serviciosrutas';
    const path = req.nextUrl.pathname.replace(/\/$/, '');
    const permitido = path === base || path.startsWith(`${base}/reportes`);
    if (username === 'rep' && !permitido) {
      return NextResponse.redirect(new URL('/trackvelnew/serviciosrutas', req.url));
    }

    return NextResponse.next();
  },
  {
    callbacks: {
      authorized: ({ token, req }) => {
        if (req.nextUrl.pathname === "/trackvelnew/seguimientounidad") {
          return true;
        }
        return !!token;
      },
    },
  }
);

export const config = {
  matcher: ["/trackvelnew/:path*"],
};