const SECRET_KEYS = /^(api_key|password)$/i;

/** Ganti nilai rahasia di dalam response API sebelum dikirim ke chat. */
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SECRET_KEYS.test(key) && typeof val === "string" ? "***" : redact(val);
    }
    return out;
  }
  return value;
}
