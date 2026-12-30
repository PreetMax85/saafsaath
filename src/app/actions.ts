"use server";

import { revalidatePath } from "next/cache";
import { getDb, type DB } from "@/db";
import { getViewer, type Viewer } from "@/server/auth";
import * as S from "@/server/cleanups";
import * as C from "@/server/community";
import { UserError } from "@/server/core";

export type Result<T = unknown> = { ok: true; data: T } | { ok: false; error: string };

async function act<T>(fn: (db: DB, me: Viewer) => Promise<T>): Promise<Result<T>> {
  try {
    const me = await getViewer();
    if (!me) return { ok: false, error: "Please log in first." };
    const data = await fn(await getDb(), me);
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}

// Arguments come straight from the network, so ids are forced to strings here
// and everything else is validated in the service functions.
export const createCleanup = async (kind: "live" | "drive", input: unknown) => act((db, me) => S.createCleanup(db, me, kind === "live" ? "live" : "drive", input));
export const joinCleanup = async (id: string, bringing: unknown) => act((db, me) => S.joinCleanup(db, me, String(id), bringing));
export const leaveCleanup = async (id: string) => act((db, me) => S.leaveCleanup(db, me, String(id)));
export const answerRequest = async (id: string, userId: string, accept: boolean) => act((db, me) => S.answerRequest(db, me, String(id), String(userId), accept === true));
export const removePerson = async (id: string, userId: string) => act((db, me) => S.removePerson(db, me, String(id), String(userId)));
export const startCleanup = async (id: string) => act((db, me) => S.startCleanup(db, me, String(id)));
export const checkIn = async (id: string, code: unknown) => act((db, me) => S.checkIn(db, me, String(id), code));
export const markHere = async (id: string, userId: string) => act((db, me) => S.markHere(db, me, String(id), String(userId)));
export const checkOut = async (id: string) => act((db, me) => S.checkOut(db, me, String(id)));
export const comeBack = async (id: string) => act((db, me) => S.comeBack(db, me, String(id)));
export const editCleanup = async (id: string, input: unknown) => act((db, me) => S.editCleanup(db, me, String(id), input));
export const addTime = async (id: string) => act((db, me) => S.addTime(db, me, String(id)));
export const acceptAll = async (id: string, shown: unknown) => act((db, me) => S.acceptAll(db, me, String(id), shown));
export const undoHere = async (id: string, userId: string) => act((db, me) => S.undoHere(db, me, String(id), String(userId)));
export const recordMissed = async (id: string) => act((db, me) => S.recordMissed(db, me, String(id)));
export const addGuest = async (id: string, name: unknown) => act((db, me) => S.addGuest(db, me, String(id), name));
export const removeGuest = async (id: string, guestId: string) => act((db, me) => S.removeGuest(db, me, String(id), String(guestId)));
export const finishCleanup = async (id: string, input: unknown) => act((db, me) => S.finishCleanup(db, me, String(id), input));
export const cancelCleanup = async (id: string, reason: string) => act((db, me) => S.cancelCleanup(db, me, String(id), reason));
export const postMessage = async (id: string, body: string) => act((db, me) => S.postMessage(db, me, String(id), body));

export const addPhoto = async (form: FormData) => act(async (db, me) => {
  const file = form.get("photo");
  if (!(file instanceof Blob)) throw new UserError("Choose a photo first.");
  const kind = form.get("kind"), id = String(form.get("id"));
  const bytes = Buffer.from(await file.arrayBuffer());
  await C.addPhoto(db, me, kind === "spot" ? { spotId: id, kind } : { cleanupId: id, kind: kind === "after" ? "after" : "before" }, bytes);
});
export const reportSpot = async (input: unknown) => act((db, me) => C.reportSpot(db, me, input));
export const createCrew = async (input: unknown) => act((db, me) => C.createCrew(db, me, input));
export const setCrew = async (id: string | null) => act((db, me) => C.setCrew(db, me, id ? String(id) : null));
export const updateProfile = async (input: unknown) => act((db, me) => C.updateProfile(db, me, input));
export const acceptSafety = async (adult: boolean, rules: boolean) => act((db, me) => C.acceptSafety(db, me, adult === true, rules === true));
/** For someone who came to join: agreeing to the rules and joining is one step. If they can't be let in, the cleanup's page says why. */
export const acceptAndJoin = async (adult: boolean, rules: boolean, id: string) => act(async (db, me) => {
  await C.acceptSafety(db, me, adult === true, rules === true);
  await S.joinCleanup(db, { ...me, safetyAcceptedAt: new Date() }, String(id), []).catch((e) => { if (!(e instanceof UserError)) throw e; });
});
export const deleteAccount = async () => act((db, me) => C.deleteAccount(db, me));
export const markRead = async () => act(async (db, me) => { await C.markRead(db, me); });
export const fileReport = async (input: unknown) => act((db, me) => C.fileReport(db, me, input));
export const blockUser = async (id: string) => act((db, me) => C.blockUser(db, me, String(id)));
export const unblockUser = async (id: string) => act(async (db, me) => { await C.unblockUser(db, me, String(id)); });
export const resolveReport = async (id: string, action: string) => act((db, me) => {
  if (action !== "dismiss" && action !== "hide" && action !== "suspend") throw new UserError("Unknown action.");
  return C.resolveReport(db, me, String(id), action);
});
export const liftSuspension = async (id: string) => act((db, me) => C.liftSuspension(db, me, String(id)));
