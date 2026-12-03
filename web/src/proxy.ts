import { NextRequest, NextResponse } from "next/server";
import { buildCspHeader } from "@/lib/security";

export function proxy(request: NextRequest) {
  const isDev = process.env.NODE_ENV === "development";
  const pathname = request.nextUrl.pathname;
  const requestHeaders = new Headers(request.headers);

  if (pathname.toLowerCase().endsWith(".svg")) {
    requestHeaders.delete("x-nonce");
    requestHeaders.delete("Content-Security-Policy");
    const response = NextResponse.next({
      request: { headers: requestHeaders },
    });
    response.headers.set(
      "Content-Security-Policy",
      buildCspHeader({ pathname, nonce: "", isDev })
    );
    return response;
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCspHeader({ pathname, nonce, isDev });

  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
