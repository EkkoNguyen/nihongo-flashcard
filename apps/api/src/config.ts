import { z } from "zod";
import { fileURLToPath } from "node:url";

const envFilePath = fileURLToPath(new URL("../../../.env", import.meta.url));

try {
  if (process.env.NODE_ENV !== "production") process.loadEnvFile(envFilePath);
} catch (error) {
  if (
    typeof error !== "object" ||
    error === null ||
    !("code" in error) ||
    error.code !== "ENOENT"
  ) {
    throw error;
  }
}

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  API_HOST: z.string().default("0.0.0.0"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  OBOE_PROVISIONING: z.enum(["0", "1"]).default("0"),
  OBOE_ORIGIN_SECRET: z.string().min(32).optional(),
  // Keep this exact web origin aligned with BETTER_AUTH_URL and the client API URL.
  WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
  MONGODB_URI: z
    .string()
    .optional()
    .refine(
      (value) =>
        value === undefined ||
        value.startsWith("mongodb://") ||
        value.startsWith("mongodb+srv://"),
      "MONGODB_URI must use mongodb:// or mongodb+srv://",
    ),
  MONGODB_DATABASE: z.string().default("kotoba_loop_dev"),
  BETTER_AUTH_SECRET: z.string().min(32).optional(),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),
  EMAIL_PROVIDER: z.enum(["resend", "brevo"]).default("resend"),
  REMINDERS_ENABLED: z.enum(["0", "1"]).optional(),
  BREVO_FROM: z.string().optional(),
  BREVO_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  EMAIL_API_KEY: z.string().optional(),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET_NAME: z.string().optional(),
});

export const parseConfig = (environment: NodeJS.ProcessEnv) => {
  const hosted = environment.NODE_ENV === "production";
  const parsed = envSchema.safeParse({
    ...environment,
    API_PORT: hosted
      ? (environment.PORT ?? environment.API_PORT)
      : environment.API_PORT,
  });
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join("."));
    throw new Error(`Invalid API settings: ${fields.join(", ")}`);
  }
  const settings = parsed.data;
  if (hosted) {
    // The host allocates its outbound addresses before Atlas can allow them.
    // This state has no credentials and cannot register account or data routes.
    if (settings.OBOE_PROVISIONING === "1" && !settings.MONGODB_URI) {
      if (
        settings.BETTER_AUTH_SECRET ||
        settings.OBOE_ORIGIN_SECRET ||
        settings.EMAIL_API_KEY ||
        settings.BREVO_API_KEY
      )
        throw new Error(
          "Provisioning without a database must not load credentials.",
        );
      return settings;
    }
    if (
      !settings.MONGODB_URI ||
      /_(dev|test)$/i.test(settings.MONGODB_DATABASE) ||
      !settings.MONGODB_DATABASE
    )
      throw new Error("Configure a dedicated MongoDB database for production.");
    if (!settings.BETTER_AUTH_SECRET)
      throw new Error("BETTER_AUTH_SECRET is required for production.");
    if (
      !settings.OBOE_ORIGIN_SECRET ||
      settings.OBOE_ORIGIN_SECRET === settings.BETTER_AUTH_SECRET
    )
      throw new Error("Production requires an independent OBOE_ORIGIN_SECRET.");
    for (const value of [settings.WEB_ORIGIN, settings.BETTER_AUTH_URL]) {
      const url = new URL(value);
      if (url.protocol !== "https:" || value !== url.origin)
        throw new Error(
          "Production origins must be HTTPS origins without paths.",
        );
    }
  }
  return settings;
};

export const config = parseConfig(process.env);
