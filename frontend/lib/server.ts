import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { api, ApiError, enc } from "./api";

/** Fetch from the API; a 404 shows the nearest not-found page, other errors the error page. */
export async function load<T>(path: string): Promise<T> {
  try {
    return await api<T>(path);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 422)) notFound();
    throw e;
  }
}

/** Fetch as the signed-in user by passing their session cookie on. Not signed in → login page. */
export async function loadAuthed<T>(path: string, next: string): Promise<T> {
  const cookie = (await cookies()).toString();
  try {
    return await api<T>(path, { headers: { cookie } });
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) redirect(`/login?next=${enc(next)}`);
    if (e instanceof ApiError && e.status === 403) redirect("/staff/orders");
    throw e;
  }
}

export function tablePath(shop: string, table: string) {
  // Only plain positive numbers are table numbers: "5", not "05" or "5abc".
  if (!/^[1-9]\d{0,3}$/.test(table)) notFound();
  return `/shops/${enc(shop)}/tables/${table}`;
}
