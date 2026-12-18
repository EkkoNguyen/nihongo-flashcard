import type { Db } from "mongodb";
export type DeckPreference = {
  deckId: string;
  enabled: boolean;
  priority: number;
};
export const settingsCollection = (db: Db) =>
  db.collection<{
    _id: string;
    goal: number;
    newLimit: number;
    days: number[];
    timezone: string;
    inAppReminder?: boolean;
    emailReminder?: boolean;
    reminderTime?: string;
    deckPreferences?: DeckPreference[];
  }>("studySettings");
export const defaults = {
  goal: 20,
  newLimit: 10,
  days: [1, 2, 3, 4, 5, 6, 0],
  timezone: "Asia/Ho_Chi_Minh",
  inAppReminder: false,
  emailReminder: false,
  reminderTime: "20:00",
  deckPreferences: [] as DeckPreference[],
};
