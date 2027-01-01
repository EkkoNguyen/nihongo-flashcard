import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { describeApi, useTestApp } from "../../../testing/useTestApp.js";
describeApi("sharing API", () => {
  const fixture = useTestApp();
  it("copies a base deck into the signed-in learner's private library", async () => {
    const signup = await fixture.register({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers: { origin: "http://localhost:5173" },
      payload: {
        name: "Learner",
        email: "copy@example.test",
        password: "testing-password-123",
      },
    });
    expect(signup.statusCode).toBe(200);
    const cookie = signup.cookies
      .map(({ name, value }) => `${name}=${value}`)
      .join("; ");
    const anonymous = await fixture.app.inject({
      method: "POST",
      url: "/api/base-decks/n5/copy",
    });
    expect(anonymous.statusCode).toBe(401);
    const copied = await fixture.app.inject({
      method: "POST",
      url: "/api/base-decks/n5/copy",
      headers: { cookie },
    });
    expect(copied.statusCode).toBe(201);
    const deckId = copied.json().id as string;
    expect(copied.json().copiedFrom).toBe("n5");
    const library = await fixture.app.inject({
      method: "GET",
      url: "/api/decks",
      headers: { cookie },
    });
    expect(library.json()).toContainEqual(
      expect.objectContaining({ id: deckId, copiedFrom: "n5" }),
    );
    const result = await fixture.app.inject({
      method: "GET",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie },
    });
    expect(result.statusCode).toBe(200);
    const { localizedBaseDecks } = await import("@nihongo/shared");
    expect(result.json()).toHaveLength(
      localizedBaseDecks("vi").find((item) => item.id === "n5")!.cards.length,
    );
    expect(result.json()[0]).toMatchObject({
      japanese: "学校",
      meaning: "trường học",
    });
    const english = await fixture.app.inject({
      method: "POST",
      url: "/api/base-decks/n5/copy",
      headers: { cookie },
      payload: { locale: "en" },
    });
    expect(english.statusCode).toBe(201);
    expect(english.json().title).toBe("Basic N5 vocabulary");
    const englishCards = await fixture.app.inject({
      method: "GET",
      url: `/api/decks/${english.json().id}/cards`,
      headers: { cookie },
    });
    expect(englishCards.json()[0]).toMatchObject({
      japanese: "学校",
      meaning: "school",
    });
  });

  it("accepts authenticated community reports and lets operators resolve them", async () => {
    const register = async (email: string) => {
      const response = await fixture.register({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers: { origin: "http://localhost:5173" },
        payload: { name: "Learner", email, password: "testing-password-123" },
      });
      expect(response.statusCode).toBe(200);
      return response.cookies
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    };
    const owner = await register("report-owner@example.test");
    const reporter = await register("report-user@example.test");
    const deck = await fixture.app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "Reportable" },
    });
    const id = deck.json().id as string;
    await fixture.app.inject({
      method: "POST",
      url: `/api/decks/${id}/cards`,
      headers: { cookie: owner },
      payload: { japanese: "水", meaning: "nước" },
    });
    const path = `/api/public-decks/${id}/reports`;
    expect(
      (
        await fixture.app.inject({
          method: "POST",
          url: path,
          payload: { category: "spam" },
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (
        await fixture.app.inject({
          method: "POST",
          url: path,
          headers: { cookie: reporter },
          payload: { category: "spam" },
        })
      ).statusCode,
    ).toBe(404);
    await fixture.app.inject({
      method: "PATCH",
      url: `/api/decks/${id}/visibility`,
      headers: { cookie: owner },
      payload: { visibility: "public" },
    });
    expect(
      (
        await fixture.app.inject({
          method: "POST",
          url: path,
          headers: { cookie: owner },
          payload: { category: "spam" },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await fixture.app.inject({
          method: "POST",
          url: path,
          headers: { cookie: reporter },
          payload: { category: "spam", details: "x".repeat(501) },
        })
      ).statusCode,
    ).toBe(400);
    const created = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: { cookie: reporter },
      payload: { category: "spam", details: "Review this" },
    });
    expect(created.json()).toEqual({ submitted: true, alreadyReported: false });
    const duplicate = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: { cookie: reporter },
      payload: { category: "spam" },
    });
    expect(duplicate.json()).toEqual({
      submitted: true,
      alreadyReported: true,
    });
    const db = fixture.db;
    const report = await db
      .collection<{ _id: string; deckId: string; status: string }>(
        "deckReports",
      )
      .findOne({ deckId: id });
    const { resolveDeckReport } = await import("../../../moderation.js");
    expect(await resolveDeckReport(db, report!._id, "unpublish")).toBe(true);
    expect(await resolveDeckReport(db, report!._id, "unpublish")).toBe(true);
    expect(await resolveDeckReport(db, report!._id, "dismiss")).toBe(false);
    expect(
      (
        await fixture.app.inject({
          method: "GET",
          url: `/api/public-decks/${id}`,
        })
      ).statusCode,
    ).toBe(404);
  });

  it("publishes explicitly and copies a public deck independently", async () => {
    const headers = { origin: "http://localhost:5173" };
    const register = async (email: string) => {
      const result = await fixture.register({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers,
        payload: {
          name: "Community learner",
          email,
          password: "testing-password-123",
        },
      });
      expect(result.statusCode).toBe(200);
      return result.cookies
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    };
    const owner = await register("share-owner@example.test");
    const other = await register("share-other@example.test");
    const deck = await fixture.app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "Động vật", jlptLevel: "N5" },
    });
    const deckId = deck.json().id as string;
    const card = await fixture.app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie: owner },
      payload: { japanese: "猫", meaning: "mèo" },
    });
    expect(
      (
        await fixture.app.inject({
          method: "GET",
          url: `/api/public-decks/${deckId}`,
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await fixture.app.inject({
          method: "PATCH",
          url: `/api/decks/${deckId}/visibility`,
          headers: { cookie: other },
          payload: { visibility: "public" },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await fixture.app.inject({
          method: "PATCH",
          url: `/api/decks/${deckId}/visibility`,
          headers: { cookie: owner },
          payload: { visibility: "public" },
        })
      ).statusCode,
    ).toBe(200);
    const publicDeck = await fixture.app.inject({
      method: "GET",
      url: `/api/public-decks/${deckId}`,
    });
    expect(publicDeck.json().cards[0].meaning).toBe("mèo");
    expect(publicDeck.json().author).toBeNull();
    expect(
      (
        await fixture.app.inject({
          method: "PATCH",
          url: `/api/decks/${deckId}/visibility`,
          headers: { cookie: owner },
          payload: { visibility: "public", showAuthor: true },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await fixture.app.inject({
          method: "GET",
          url: `/api/public-decks/${deckId}`,
        })
      ).json().author,
    ).toBe("Community learner");
    const matching = await fixture.app.inject({
      method: "GET",
      url: `/api/public-decks?q=${encodeURIComponent("Động vật")}&level=N5&type=vocabulary`,
    });
    expect(matching.statusCode).toBe(200);
    expect(matching.json()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: deckId,
          jlptLevel: "N5",
          cardTypes: ["vocabulary"],
          count: 1,
          author: "Community learner",
        }),
      ]),
    );
    const mismatch = await fixture.app.inject({
      method: "GET",
      url: "/api/public-decks?level=N4&type=kanji",
    });
    expect(
      mismatch.json().some((item: { id: string }) => item.id === deckId),
    ).toBe(false);
    expect(
      (
        await fixture.app.inject({
          method: "GET",
          url: "/api/public-decks?level=N6",
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await fixture.app.inject({
          method: "POST",
          url: `/api/public-decks/${deckId}/copy`,
        })
      ).statusCode,
    ).toBe(401);
    const copied = await fixture.app.inject({
      method: "POST",
      url: `/api/public-decks/${deckId}/copy`,
      headers: { cookie: other },
    });
    expect(copied.statusCode).toBe(201);
    expect(copied.json().visibility).toBe("private");
    expect(copied.json().jlptLevel).toBe("N5");
    expect(copied.json().copiedFrom).toBe(`community:${deckId}`);
    const copyId = copied.json().id as string;
    const library = await fixture.app.inject({
      method: "GET",
      url: "/api/decks",
      headers: { cookie: other },
    });
    expect(library.json()).toContainEqual(
      expect.objectContaining({
        id: copyId,
        copiedFrom: `community:${deckId}`,
      }),
    );
    await fixture.app.inject({
      method: "PATCH",
      url: `/api/decks/${deckId}/cards/${card.json().id}`,
      headers: { cookie: owner },
      payload: { japanese: "猫", meaning: "con mèo mới" },
    });
    await fixture.app.inject({
      method: "PATCH",
      url: `/api/decks/${deckId}/visibility`,
      headers: { cookie: owner },
      payload: { visibility: "private" },
    });
    expect(
      (
        await fixture.app.inject({
          method: "GET",
          url: `/api/public-decks/${deckId}`,
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await fixture.app.inject({
          method: "POST",
          url: `/api/public-decks/${deckId}/copy`,
          headers: { cookie: other },
        })
      ).statusCode,
    ).toBe(404);
    const copiedCards = await fixture.app.inject({
      method: "GET",
      url: `/api/decks/${copyId}/cards`,
      headers: { cookie: other },
    });
    expect(copiedCards.json()[0].meaning).toBe("mèo");
    expect(
      (
        await fixture.app.inject({
          method: "GET",
          url: `/api/public-decks/${copyId}`,
        })
      ).statusCode,
    ).toBe(404);
  });

  it("filters public decks before paging and never returns private decks", async () => {
    const db = fixture.db;
    const prefix = `paging-${randomUUID()}`;
    const ownerId = randomUUID();
    const now = new Date();
    const entries = Array.from({ length: 53 }, (_, index) => ({
      _id: randomUUID(),
      ownerId,
      title: `${prefix}-${index}`,
      visibility: index === 52 ? "private" : "public",
      jlptLevel: "N5",
      createdAt: now,
      updatedAt: new Date(now.getTime() - index),
    }));
    await db.collection<{ _id: string }>("decks").insertMany(entries);
    await db.collection<{ _id: string }>("cards").insertMany(
      entries.map((deck) => ({
        _id: randomUUID(),
        ownerId,
        deckId: deck._id,
        cardType: "vocabulary",
        position: 0,
        content: { japanese: "水", meaning: "nước", reading: "みず" },
        createdAt: now,
        updatedAt: now,
      })),
    );
    const query = `q=${encodeURIComponent(prefix)}&level=N5&type=vocabulary`;
    const first = await fixture.app.inject({
      method: "GET",
      url: `/api/public-decks?${query}&offset=0`,
    });
    const second = await fixture.app.inject({
      method: "GET",
      url: `/api/public-decks?${query}&offset=50`,
    });
    expect(first.statusCode).toBe(200);
    expect(first.json()).toHaveLength(51);
    expect(second.json()).toHaveLength(2);
    expect(second.json().map((item: { id: string }) => item.id)).not.toContain(
      entries[52]._id,
    );
    const later = await fixture.app.inject({
      method: "GET",
      url: `/api/public-decks?q=${encodeURIComponent(`${prefix}-51`)}`,
    });
    expect(later.json()).toHaveLength(1);
    expect(later.json()[0].id).toBe(entries[51]._id);
  });
});
