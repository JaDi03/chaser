import { NextRequest, NextResponse } from "next/server";
import rawNetworks from "@/generated/networks.json";
import { buildCspHeader } from "@/lib/security";

interface SyncedNetworkUrls {
  rpcUrl?: string;
  reactive?: { rpcUrl?: string };
}

const APP_RPC_ORIGINS: string[] = Array.from(
  new Set(
    Object.values(rawNetworks as Record<string, SyncedNetworkUrls>)
      .flatMap((net) => [net.rpcUrl, net.reactive?.rpcUrl])
      .filter((u): u is string => typeof u === "string" && u.length > 0)
  )
);

function isAppRoute(pathname: string): boolean {
  return pathname === "/app" || pathname.startsWith("/app/");
}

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
  const csp = buildCspHeader({
    pathname,
    nonce,
    isDev,
    connectOrigins: isAppRoute(pathname) ? APP_RPC_ORIGINS : undefined,
  });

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
