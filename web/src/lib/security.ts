const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export function safeExternalUrl(
  raw: string | null | undefined,
  options?: { allowLocalHttp?: boolean }
): string | null {
  if (!raw || /[\r\n\0]/.test(raw)) return null;
  const allowLocalHttp =
    options?.allowLocalHttp ?? process.env.NODE_ENV === "development";
  try {
    const parsed = new URL(raw.trim());
    if (parsed.username || parsed.password) return null;
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
    if (
      allowLocalHttp &&
      parsed.protocol === "http:" &&
      LOCAL_HOSTS.has(parsed.hostname)
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function explorerAddressUrl(
  explorerBase: string | null | undefined,
  address: string | null | undefined
): string | null {
  if (
    !explorerBase ||
    !address ||
    address.length !== 42 ||
    !/^0x[a-fA-F0-9]{40}$/.test(address)
  ) {
    return null;
  }
  const base = safeExternalUrl(explorerBase, { allowLocalHttp: false });
  if (!base) return null;
  const parsed = new URL(base);
  return new URL(`/address/${address}`, parsed.origin).toString();
}

export function explorerTxUrl(
  explorerBase: string | null | undefined,
  txHash: string | null | undefined
): string | null {
  if (
    !explorerBase ||
    !txHash ||
    txHash.length !== 66 ||
    !/^0x[a-fA-F0-9]{64}$/.test(txHash)
  ) {
    return null;
  }
  const base = safeExternalUrl(explorerBase, { allowLocalHttp: false });
  if (!base) return null;
  const parsed = new URL(base);
  return new URL(`/tx/${txHash}`, parsed.origin).toString();
}

export function sanitizeConnectOrigins(
  rawOrigins: readonly string[] | undefined
): string[] {
  if (!rawOrigins || rawOrigins.length === 0) return [];
  const valid = new Set<string>();
  for (const raw of rawOrigins) {
    if (!raw || /[\r\n\0\s;]/.test(raw)) continue;
    try {
      const parsed = new URL(raw);
      if (parsed.username || parsed.password) continue;
      if (parsed.protocol !== "https:" && parsed.protocol !== "wss:") continue;
      valid.add(parsed.origin);
    } catch {
      continue;
    }
  }
  return Array.from(valid).sort();
}

export function buildCspHeader(params: {
  pathname: string;
  nonce: string;
  isDev: boolean;
  connectOrigins?: readonly string[];
}): string {
  if (params.pathname.toLowerCase().endsWith(".svg")) {
    return "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none';";
  }

  const allowedConnect = sanitizeConnectOrigins(params.connectOrigins);
  const connectSrc =
    allowedConnect.length > 0
      ? `connect-src 'self' ${allowedConnect.join(" ")}`
      : "connect-src 'self'";

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${params.nonce}' 'strict-dynamic'${params.isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    params.isDev
      ? "style-src-elem 'self' 'unsafe-inline'"
      : `style-src-elem 'self' 'nonce-${params.nonce}'`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    connectSrc,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];

  if (!params.isDev) {
    directives.push("upgrade-insecure-requests");
  }

  return `${directives.join("; ")};`;
}
