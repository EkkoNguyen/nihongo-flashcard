import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { config } from "./config.js";

export type MediaStore = {
  put: (data: Buffer, type: string) => Promise<string>;
  get: (key: string) => Promise<Buffer>;
  delete: (key: string) => Promise<void>;
};

const directory = fileURLToPath(new URL("../.media/", import.meta.url));
const localPath = (key: string) => {
  if (!/^[a-f0-9-]{36}$/.test(key)) throw new Error("Invalid media key");
  return fileURLToPath(new URL(key, new URL("../.media/", import.meta.url)));
};

export function createMediaStore(): MediaStore | undefined {
  if (config.NODE_ENV === "test") {
    const files = new Map<string, Buffer>();
    return {
      async put(data) {
        const key = randomUUID();
        files.set(key, Buffer.from(data));
        return key;
      },
      async get(key) {
        const data = files.get(key);
        if (!data) throw new Error("Media data is missing.");
        return data;
      },
      async delete(key) {
        files.delete(key);
      },
    };
  }
  const {
    R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME,
  } = config;
  if (
    R2_ACCOUNT_ID &&
    R2_ACCESS_KEY_ID &&
    R2_SECRET_ACCESS_KEY &&
    R2_BUCKET_NAME
  ) {
    const client = new S3Client({
      region: "auto",
      endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: R2_ACCESS_KEY_ID,
        secretAccessKey: R2_SECRET_ACCESS_KEY,
      },
    });
    return {
      async put(data, type) {
        const key = randomUUID();
        await client.send(
          new PutObjectCommand({
            Bucket: R2_BUCKET_NAME,
            Key: key,
            Body: data,
            ContentType: type,
          }),
        );
        return key;
      },
      async get(key) {
        const response = await client.send(
          new GetObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key }),
        );
        if (!response.Body) throw new Error("Audio data is missing.");
        return Buffer.from(await response.Body.transformToByteArray());
      },
      async delete(key) {
        await client.send(
          new DeleteObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key }),
        );
      },
    };
  }
  if (config.NODE_ENV !== "development") return undefined;
  return {
    async put(data) {
      const key = randomUUID();
      await mkdir(directory, { recursive: true });
      await writeFile(localPath(key), data, { flag: "wx" });
      return key;
    },
    async get(key) {
      return readFile(localPath(key));
    },
    async delete(key) {
      try {
        await unlink(localPath(key));
      } catch (error) {
        if (!(
          error instanceof Error &&
          "code" in error &&
          error.code === "ENOENT"
        ))
          throw error;
      }
    },
  };
}
