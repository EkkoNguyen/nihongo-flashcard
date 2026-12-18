import { expect, it } from "vitest";
import { describeApi, useTestApp } from "../../../testing/useTestApp.js";
describeApi("media API", () => {
  const fixture = useTestApp();
  it("stores audio only for the card owner and cleans it up on deletion", async () => {
    const headers = { origin: "http://localhost:5173" };
    const register = async (email: string) => {
      const response = await fixture.app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers,
        payload: { name: "Learner", email, password: "testing-password-123" },
      });
      expect(response.statusCode).toBe(200);
      return response.cookies
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    };
    const owner = await register("audio-owner@example.test");
    const other = await register("audio-other@example.test");
    const deck = await fixture.app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "Audio" },
    });
    const deckId = deck.json().id as string;
    const card = await fixture.app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie: owner },
      payload: { japanese: "水", meaning: "nước" },
    });
    const cardId = card.json().id as string;
    const path = `/api/decks/${deckId}/cards/${cardId}/audio`;
    const boundary = "kotoba-test-boundary";
    const audio = Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00]);
    const payload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="sample.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n`,
      ),
      audio,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const uploaded = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: {
        cookie: owner,
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      payload,
    });
    expect(uploaded.statusCode).toBe(200);
    const denied = await fixture.app.inject({
      method: "GET",
      url: path,
      headers: { cookie: other },
    });
    expect(denied.statusCode).toBe(404);
    const loaded = await fixture.app.inject({
      method: "GET",
      url: path,
      headers: { cookie: owner },
    });
    expect(loaded.statusCode).toBe(200);
    expect(loaded.rawPayload).toEqual(audio);
    expect(loaded.headers["cache-control"]).toBe("private, no-store");
    const deniedDelete = await fixture.app.inject({
      method: "DELETE",
      url: path,
      headers: { cookie: other },
    });
    expect(deniedDelete.statusCode).toBe(404);
    const deletedAudio = await fixture.app.inject({
      method: "DELETE",
      url: path,
      headers: { cookie: owner },
    });
    expect(deletedAudio.statusCode).toBe(204);
    expect(fixture.media.size).toBe(0);
    const missing = await fixture.app.inject({
      method: "GET",
      url: path,
      headers: { cookie: owner },
    });
    expect(missing.statusCode).toBe(404);
    const deleted = await fixture.app.inject({
      method: "DELETE",
      url: `/api/decks/${deckId}/cards/${cardId}`,
      headers: { cookie: owner },
    });
    expect(deleted.statusCode).toBe(204);
    expect(fixture.media.size).toBe(0);
  });

  it("stores image only for the card owner and cleans it up on deletion", async () => {
    const headers = { origin: "http://localhost:5173" };
    const register = async (email: string) => {
      const response = await fixture.app.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers,
        payload: { name: "Learner", email, password: "testing-password-123" },
      });
      expect(response.statusCode).toBe(200);
      return response.cookies
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
    };
    const owner = await register("image-owner@example.test");
    const other = await register("image-other@example.test");
    const deck = await fixture.app.inject({
      method: "POST",
      url: "/api/decks",
      headers: { cookie: owner },
      payload: { title: "Image" },
    });
    const deckId = deck.json().id as string;
    const card = await fixture.app.inject({
      method: "POST",
      url: `/api/decks/${deckId}/cards`,
      headers: { cookie: owner },
      payload: { japanese: "水", meaning: "nước" },
    });
    const cardId = card.json().id as string;
    const path = `/api/decks/${deckId}/cards/${cardId}/image`;
    const boundary = "kotoba-test-boundary";
    const image = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const payload = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="sample.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      image,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const uploaded = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: {
        cookie: owner,
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      payload,
    });
    expect(uploaded.statusCode).toBe(200);
    const invalid = await fixture.app.inject({
      method: "POST",
      url: path,
      headers: {
        cookie: owner,
        "content-type": `multipart/form-data; boundary=${boundary}`,
      },
      payload: Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="fake.png"\r\nContent-Type: image/png\r\n\r\nnot-a-png\r\n--${boundary}--\r\n`,
      ),
    });
    expect(invalid.statusCode).toBe(400);
    const denied = await fixture.app.inject({
      method: "GET",
      url: path,
      headers: { cookie: other },
    });
    expect(denied.statusCode).toBe(404);
    const loaded = await fixture.app.inject({
      method: "GET",
      url: path,
      headers: { cookie: owner },
    });
    expect(loaded.statusCode).toBe(200);
    expect(loaded.rawPayload).toEqual(image);
    expect(loaded.headers["cache-control"]).toBe("private, no-store");
    const deniedDelete = await fixture.app.inject({
      method: "DELETE",
      url: path,
      headers: { cookie: other },
    });
    expect(deniedDelete.statusCode).toBe(404);
    const deletedImage = await fixture.app.inject({
      method: "DELETE",
      url: path,
      headers: { cookie: owner },
    });
    expect(deletedImage.statusCode).toBe(204);
    expect(fixture.media.size).toBe(0);
    const missing = await fixture.app.inject({
      method: "GET",
      url: path,
      headers: { cookie: owner },
    });
    expect(missing.statusCode).toBe(404);
    const deleted = await fixture.app.inject({
      method: "DELETE",
      url: `/api/decks/${deckId}/cards/${cardId}`,
      headers: { cookie: owner },
    });
    expect(deleted.statusCode).toBe(204);
    expect(fixture.media.size).toBe(0);
  });
});
