import { createHmac, timingSafeEqual } from "crypto";

export function constantTimeEqual(left: string, right: string) {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  if (leftBytes.length !== rightBytes.length || leftBytes.length === 0) return false;
  return timingSafeEqual(leftBytes, rightBytes);
}

export function verifyMetaSignature(rawBody: string, header: string | null, appSecret: string) {
  if (!header || !header.startsWith("sha256=")) return false;
  const received = header.slice("sha256=".length);
  const expected = createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  return constantTimeEqual(received, expected);
}

export function verifyResendSignature(args: { rawBody: string; secret: string; id: string | null; timestamp: string | null; signature: string | null; now?: number }) {
  if (!args.id || !args.timestamp || !args.signature || !/^\d+$/.test(args.timestamp)) return false;
  const timestampSeconds = Number(args.timestamp);
  const nowSeconds = Math.floor((args.now ?? Date.now()) / 1000);
  if (!Number.isFinite(timestampSeconds) || Math.abs(nowSeconds - timestampSeconds) > 300) return false;
  const secretBytes = args.secret.startsWith("whsec_") ? Buffer.from(args.secret.slice(6), "base64") : Buffer.from(args.secret, "utf8");
  const expected = createHmac("sha256", secretBytes).update(`${args.id}.${args.timestamp}.${args.rawBody}`, "utf8").digest("base64");
  return args.signature.split(" ").some((candidate) => {
    const [version, value] = candidate.split(",", 2);
    return version === "v1" && constantTimeEqual(value ?? "", expected);
  });
}
