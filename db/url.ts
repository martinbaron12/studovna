/** Connection string z Vercel/Neon integrace – bez ohledu na zvolený prefix. */
export function databaseUrl(): string | undefined {
  const env = process.env;
  return (
    env.DATABASE_URL ||
    env.POSTGRES_URL ||
    env.STORAGE_DATABASE_URL ||
    env.STORAGE_POSTGRES_URL ||
    Object.entries(env).find(([k, v]) => /_DATABASE_URL$/.test(k) && v?.startsWith("postgres"))?.[1] ||
    undefined
  );
}
