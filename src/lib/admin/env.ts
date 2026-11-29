// Konfigurasi: process.env -> file .env (lihat db/env.mjs).
export { getEnv } from "../../../db/env.mjs";
export const isProd = () => process.env.NODE_ENV === "production" || Boolean((import.meta as any).env?.PROD);
