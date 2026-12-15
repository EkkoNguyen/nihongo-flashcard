import { connectMongo } from "../db/mongo.js";
import { resolveDeckReport } from "../moderation.js";
const [action, reportId, decision] = process.argv.slice(2);
if (
  action !== "list" &&
  !(
    action === "resolve" &&
    /^[a-f0-9]{64}$/.test(reportId ?? "") &&
    (decision === "dismiss" || decision === "unpublish")
  )
)
  throw new Error(
    "Usage: moderation list | moderation resolve <report-id> <dismiss|unpublish>",
  );
const { client, db } = await connectMongo();
try {
  if (action === "list") {
    const reports = await db
      .collection("deckReports")
      .find({ status: "open" })
      .sort({ createdAt: 1 })
      .limit(100)
      .toArray();
    console.log(JSON.stringify(reports, null, 2));
  } else {
    const changed = await resolveDeckReport(
      db,
      reportId,
      decision as "dismiss" | "unpublish",
    );
    if (!changed) {
      console.error("Open report not found.");
      process.exitCode = 1;
    } else console.log("Report resolved.");
  }
} finally {
  await client.close();
}
