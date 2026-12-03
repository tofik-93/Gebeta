import "server-only";
import { notFound } from "next/navigation";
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

export function tablePath(shop: string, table: string) {
  // Only plain positive numbers are table numbers: "5", not "05" or "5abc".
  if (!/^[1-9]\d{0,3}$/.test(table)) notFound();
  return `/shops/${enc(shop)}/tables/${table}`;
}
