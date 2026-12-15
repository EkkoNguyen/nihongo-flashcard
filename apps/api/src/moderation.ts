import type { Db } from "mongodb";
type Report = { _id: string; deckId: string; status: string };
export async function resolveDeckReport(
  db: Db,
  id: string,
  decision: "dismiss" | "unpublish",
): Promise<boolean> {
  const reports = db.collection<Report>("deckReports");
  const status = decision === "dismiss" ? "dismissed" : "unpublished";
  let report = await reports.findOneAndUpdate(
    { _id: id, status: "open" },
    { $set: { status, resolvedAt: new Date() } },
    { returnDocument: "after" },
  );
  const claimed = Boolean(report);
  if (!report && decision === "unpublish")
    report = await reports.findOne({ _id: id, status: "unpublished" });
  if (!report) return false;
  try {
    if (decision === "unpublish")
      await db
        .collection<{ _id: string }>("decks")
        .updateOne(
          { _id: report.deckId },
          { $set: { visibility: "private", updatedAt: new Date() } },
        );
    return true;
  } catch (error) {
    if (claimed)
      await reports.updateOne(
        { _id: id, status },
        { $set: { status: "open" }, $unset: { resolvedAt: "" } },
      );
    throw error;
  }
}
