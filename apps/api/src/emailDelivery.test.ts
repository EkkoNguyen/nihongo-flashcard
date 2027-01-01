import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createEmailSender,
  resolveEmailConfig,
  checkBrevoSandbox,
} from "./emailDelivery.js";
afterEach(() => vi.unstubAllGlobals());
describe("email providers", () => {
  it("checks only a fixed sandbox recipient without real delivery", async () => {
    const probe = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          message:
            "We have detected you are using an unrecognised IP address 192.0.2.1. Private details",
        }),
        { status: 401 },
      ),
    );
    vi.stubGlobal("fetch", probe);
    expect(
      await checkBrevoSandbox({
        provider: "brevo",
        from: "sender@example.test",
        apiKey: "test-key",
      }),
    ).toEqual({ status: 401, reason: "ip_not_authorized" });
    expect(JSON.parse(probe.mock.calls[0][1].body)).toMatchObject({
      to: [{ email: "activation@example.test" }],
      headers: { "X-Sib-Sandbox": "drop" },
    });
  });
  it.each([
    [201, "accepted"],
    [401, "invalid_credentials"],
    [403, "access_denied"],
    [429, "throttled"],
    [503, "provider_unavailable"],
  ] as const)(
    "classifies status %i without exposing provider content",
    async (status, reason) => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              message:
                status === 401 ? "Key not found" : "private provider details",
            }),
            { status },
          ),
        ),
      );
      expect(
        await checkBrevoSandbox({
          provider: "brevo",
          from: "example@example.test",
          apiKey: "example",
        }),
      ).toEqual({ status, reason });
    },
  );
  it("defaults to Resend and selects Brevo only with its own configuration", () => {
    expect(
      resolveEmailConfig({
        EMAIL_PROVIDER: "resend",
        EMAIL_FROM: "from@example.test",
        EMAIL_API_KEY: "test-key",
      })?.provider,
    ).toBe("resend");
    expect(
      resolveEmailConfig({
        EMAIL_PROVIDER: "brevo",
        EMAIL_FROM: "from@example.test",
        EMAIL_API_KEY: "test-key",
      }),
    ).toBeUndefined();
    expect(
      resolveEmailConfig({
        EMAIL_PROVIDER: "brevo",
        BREVO_FROM: "from@example.test",
        BREVO_API_KEY: "test-key",
      })?.provider,
    ).toBe("brevo");
  });
  it("builds Brevo requests with stable idempotency and escapes HTML", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("{}", { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const send = createEmailSender({
      provider: "brevo",
      from: "from@example.test",
      apiKey: "fake-key",
    });
    const value = {
      email: "to@example.test",
      subject: "Test",
      text: "<hello>",
      idempotencyKey: "reminder/example",
    };
    await send(value);
    await send(value);
    const first = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    const second = JSON.parse(fetchMock.mock.calls[1][1].body as string);
    expect(first.headers.idempotencyKey).toMatch(
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
    );
    expect(first.headers.idempotencyKey).toBe(second.headers.idempotencyKey);
    expect(first.htmlContent).toBe("<pre>&lt;hello&gt;</pre>");
    expect(first.sender.email).toBe("from@example.test");
    expect(first.to).toEqual([{ email: "to@example.test" }]);
  });
  it("treats only a duplicate idempotency response as already processed", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: "duplicate_parameter",
            message: "Email for the idempotency key has already been processed",
          }),
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: "duplicate_parameter",
            message: "Other duplicate",
          }),
          { status: 400 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const send = createEmailSender({
      provider: "brevo",
      from: "from@example.test",
      apiKey: "fake-key",
    });
    const message = {
      email: "to@example.test",
      subject: "Test",
      text: "Test",
      idempotencyKey: "reminder/example",
    };
    await expect(send(message)).resolves.toBeUndefined();
    await expect(send(message)).rejects.toThrow("Email delivery failed");
  });
  it("preserves Resend authentication and idempotency headers", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const send = createEmailSender({
      provider: "resend",
      from: "from@example.test",
      apiKey: "fake-key",
    });
    await send({
      email: "to@example.test",
      subject: "Test",
      text: "Test",
      idempotencyKey: "reminder/example",
    });
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.resend.com/emails");
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({
      Authorization: "Bearer fake-key",
      "Idempotency-Key": "reminder/example",
    });
  });
  it.each(["resend", "brevo"] as const)(
    "sends HTML and plain text through %s",
    async (provider) => {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(new Response("{}", { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);
      await createEmailSender({
        provider,
        from: "from@example.test",
        apiKey: "fake-key",
      })({
        email: "to@example.test",
        subject: "Test",
        text: "Plain",
        html: "<p>Styled</p>",
      });
      const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
      expect(provider === "brevo" ? body.textContent : body.text).toBe("Plain");
      expect(provider === "brevo" ? body.htmlContent : body.html).toBe(
        "<p>Styled</p>",
      );
    },
  );
});
