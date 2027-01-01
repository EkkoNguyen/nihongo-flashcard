import { config } from "./config.js";
import { resolveEmailConfig, checkBrevoSandbox } from "./emailDelivery.js";

// This operator command never takes a recipient and never calls the delivery path.
const email = resolveEmailConfig(config);
if (email?.provider !== "brevo" || config.NODE_ENV === "test") {
  console.error(
    "Configure Brevo outside test mode to check the current server.",
  );
  process.exitCode = 2;
} else {
  try {
    const result = await checkBrevoSandbox(email);
    console.log(JSON.stringify(result));
    if (result.reason !== "accepted") process.exitCode = 1;
  } catch {
    console.error("Brevo sandbox unreachable");
    process.exitCode = 1;
  }
}
