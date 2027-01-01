import { createHash } from "node:crypto";
export type EmailProvider = "resend" | "brevo";
export type EmailConfig = {
  provider: EmailProvider;
  from: string;
  apiKey: string;
};
type Message = {
  email: string;
  subject: string;
  text: string;
  html?: string;
  idempotencyKey?: string;
};

export function resolveEmailConfig(config: {
  EMAIL_PROVIDER: EmailProvider;
  EMAIL_FROM?: string;
  EMAIL_API_KEY?: string;
  BREVO_FROM?: string;
  BREVO_API_KEY?: string;
}): EmailConfig | undefined {
  const from =
    config.EMAIL_PROVIDER === "brevo" ? config.BREVO_FROM : config.EMAIL_FROM;
  const apiKey =
    config.EMAIL_PROVIDER === "brevo"
      ? config.BREVO_API_KEY
      : config.EMAIL_API_KEY;
  return from && apiKey
    ? { provider: config.EMAIL_PROVIDER, from, apiKey }
    : undefined;
}
function uuidForKey(value: string): string {
  const bytes = createHash("sha256").update(value).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
// Never serialize the provider body. Brevo can include account information,
// recipient addresses, links and the requesting IP in its error message.
export function mailFailure(status: number, body: unknown) {
  const message =
    body &&
    typeof body === "object" &&
    "message" in body &&
    typeof body.message === "string"
      ? body.message
      : "";
  if (status === 401 || status === 403) {
    if (
      /unrecogni[sz]ed ip|ip address|whitelist|authori[sz]ed ip/i.test(message)
    )
      return "ip_not_authorized";
    if (/key|credential/i.test(message)) return "invalid_credentials";
    return "access_denied";
  }
  if (status === 429) return "throttled";
  if (status >= 500) return "provider_unavailable";
  return "rejected";
}
export class DeliveryFailure extends Error {
  constructor(
    readonly provider: EmailProvider,
    readonly status: number,
    readonly reason: ReturnType<typeof mailFailure>,
  ) {
    super("Email delivery failed");
  }
}
export async function checkBrevoSandbox(config: EmailConfig) {
  if (config.provider !== "brevo")
    throw new Error("Expected Brevo configuration");
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    redirect: "error",
    headers: { "api-key": config.apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      sender: { email: config.from },
      to: [{ email: "activation@example.test" }],
      subject: "Sandbox",
      textContent: "Sandbox",
      headers: { "X-Sib-Sandbox": "drop" },
    }),
    signal: AbortSignal.timeout(15000),
  });
  const status = response.status;
  if (response.ok) return { status, reason: "accepted" };
  return {
    status,
    reason: mailFailure(status, await response.json().catch(() => null)),
  };
}
export function createEmailSender(
  config: EmailConfig,
): (message: Message) => Promise<void> {
  return async ({ email, subject, text, html, idempotencyKey }) => {
    const resend = config.provider === "resend";
    const response = await fetch(
      resend
        ? "https://api.resend.com/emails"
        : "https://api.brevo.com/v3/smtp/email",
      {
        method: "POST",
        redirect: "error",
        headers: resend
          ? {
              Authorization: `Bearer ${config.apiKey}`,
              "Content-Type": "application/json",
              ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
            }
          : {
              "api-key": config.apiKey,
              "Content-Type": "application/json",
              Accept: "application/json",
            },
        body: JSON.stringify(
          resend
            ? {
                from: config.from,
                to: [email],
                subject,
                text,
                ...(html ? { html } : {}),
              }
            : {
                sender: { email: config.from, name: "Oboe Journey" },
                to: [{ email }],
                subject,
                textContent: text,
                htmlContent:
                  html ??
                  `<pre>${text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</pre>`,
                ...(idempotencyKey
                  ? { headers: { idempotencyKey: uuidForKey(idempotencyKey) } }
                  : {}),
              },
        ),
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => null);
      if (!resend && idempotencyKey && response.status === 400) {
        if (
          body &&
          typeof body === "object" &&
          "code" in body &&
          body.code === "duplicate_parameter" &&
          "message" in body &&
          typeof body.message === "string" &&
          /idempotency/i.test(body.message)
        )
          return;
      }
      throw new DeliveryFailure(
        config.provider,
        response.status,
        mailFailure(response.status, body),
      );
    }
  };
}
