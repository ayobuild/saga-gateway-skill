export const SAGA_GATEWAY_URL = "https://api.saga-gateway.id";
const TIMEOUT_MS = 30_000;
const MIME_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  pdf: "application/pdf",
  csv: "text/csv",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export type Json = Record<string, any>;

export class SagaHTTPError extends Error {
  constructor(
    message: string,
    readonly response: Json
  ) {
    super(message);
  }
}

export class SagaClient {
  constructor(private readonly apiKey: string) {}

  private requireKey() {
    if (!this.apiKey) {
      throw new Error(
        "SAGA_GATEWAY_API_KEY wajib (pakai tool get_api_key dengan nomor WA + password, lalu set env / header Authorization)"
      );
    }
  }

  private async do(
    method: string,
    path: string,
    opts: { query?: Record<string, string>; json?: unknown; form?: FormData } = {}
  ): Promise<Json> {
    const url = new URL(path, SAGA_GATEWAY_URL);
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== "") url.searchParams.set(k, v);
    }

    const headers: Record<string, string> = { Accept: "application/json" };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
    let body: BodyInit | undefined;
    if (opts.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.json);
    } else if (opts.form) {
      body = opts.form;
    }

    const res = await fetch(url, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const raw = await res.text();
    let out: Json = {};
    if (raw) {
      try {
        out = JSON.parse(raw);
      } catch {
        out.raw = raw;
      }
    }
    out._http_status = res.status;
    if (!res.ok) {
      const msg = out.message ?? out.raw ?? "";
      throw new SagaHTTPError(`saga-gateway ${res.status}: ${msg}`, out);
    }
    return out;
  }

  send(payload: Json) {
    this.requireKey();
    return this.do("POST", "/whatsapp/send", { json: payload });
  }

  statistic() {
    this.requireKey();
    return this.do("GET", "/whatsapp/statistic");
  }

  messageLogs(q: string, direction: string, limit: number) {
    this.requireKey();
    return this.do("GET", "/message-logs", {
      query: { q, direction, limit: limit > 0 ? String(limit) : "", order_by: "desc" },
    });
  }

  login(phoneNumber: string, password: string) {
    return this.do("POST", "/auth/login", {
      json: { phone_number: phoneNumber, password },
    });
  }

  scanWhatsApp(mode: string) {
    this.requireKey();
    return this.do("POST", "/whatsapp/scan", { json: { mode } });
  }

  async closeWhatsApp(): Promise<Json> {
    this.requireKey();
    try {
      return await this.do("POST", "/whatsapp/close");
    } catch (err) {
      // sudah tertutup = tujuan tercapai, jangan jadikan error
      if (err instanceof SagaHTTPError && err.response._http_status === 400 && /not found|connection closed/i.test(String(err.response.message))) {
        return { message: "WhatsApp session already closed", _http_status: 200 };
      }
      throw err;
    }
  }

  async checkRegisteredWA(phone: string): Promise<Json> {
    this.requireKey();
    try {
      return await this.do("GET", "/contacts/check-registered-whatsapp", { query: { to: phone } });
    } catch (err) {
      // "not registered" may come as non-2xx; surface the message instead of a hard error
      if (err instanceof SagaHTTPError && typeof err.response.message === "string") {
        return err.response;
      }
      throw err;
    }
  }

  async uploadMedia(data: Uint8Array, filename: string): Promise<Json> {
    this.requireKey();
    const ext = filename.split(".").pop()?.toLowerCase() ?? "";
    const type = MIME_TYPES[ext] ?? "application/octet-stream";
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(data)], { type }), filename);
    return this.do("POST", "/media", { form });
  }

  chatContacts() {
    this.requireKey();
    return this.do("GET", "/whatsapp/chat-contacts");
  }

  chatHistory(to: string, limit = 20) {
    this.requireKey();
    const safe = Math.min(Math.max(Number(limit) || 20, 1), 200);
    return this.do("GET", "/whatsapp/chat-history", { query: { to, limit: String(safe) } });
  }

  listReminders(page = 1, limit = 20, q = "") {
    this.requireKey();
    return this.do("GET", "/reminders", {
      query: {
        page: String(page > 0 ? page : 1),
        limit: String(limit > 0 ? limit : 20),
        q,
        sort_by: "desc",
      },
    });
  }

  createReminder(payload: Json) {
    this.requireKey();
    return this.do("POST", "/reminders", { json: payload });
  }
}
