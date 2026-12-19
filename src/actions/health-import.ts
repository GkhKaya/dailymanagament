"use server";

import { createHash, randomBytes } from "node:crypto";
import { connectDB } from "@/lib/db";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { HealthImportToken } from "@/models/HealthImportToken";

async function getUserId() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) throw new Error("Unauthorized");
  return session.user.id;
}

export type HealthImportStatus = { hasToken: boolean; lastUsedAt: string | null; lastImport: Record<string, unknown> | null };

export async function getHealthImportStatusAction(): Promise<{ success: boolean; data?: HealthImportStatus; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const t = await HealthImportToken.findOne({ user_id: userId }, { last_used_at: 1, last_import: 1 }).lean<{ last_used_at?: Date | null; last_import?: Record<string, unknown> | null } | null>();
    return { success: true, data: { hasToken: !!t, lastUsedAt: t?.last_used_at ? new Date(t.last_used_at).toISOString() : null, lastImport: t?.last_import ?? null } };
  } catch (e: unknown) {
    return { success: false, error: (e as Error).message };
  }
}

/** Creates a new personal token (replacing any old one) and returns it once; only its hash is stored. */
export async function createHealthImportTokenAction(): Promise<{ success: boolean; token?: string; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    const token = `dm_${randomBytes(24).toString("base64url")}`;
    const tokenHash = createHash("sha256").update(token).digest("hex");
    await HealthImportToken.findOneAndUpdate(
      { user_id: userId },
      { user_id: userId, token_hash: tokenHash, last_used_at: null, last_import: null },
      { upsert: true }
    );
    return { success: true, token };
  } catch (e: unknown) {
    return { success: false, error: (e as Error).message };
  }
}

export async function revokeHealthImportTokenAction(): Promise<{ success: boolean; error?: string }> {
  try {
    await connectDB();
    const userId = await getUserId();
    await HealthImportToken.deleteOne({ user_id: userId });
    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: (e as Error).message };
  }
}
