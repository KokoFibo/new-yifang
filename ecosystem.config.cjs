// PM2: menjalankan server admin (SSR). Halaman publik disajikan nginx dari releases/current/client
module.exports = {
  apps: [
    {
      name: "yifang-admin",
      cwd: __dirname,
      script: "releases/current/server/entry.mjs",
      node_args: "--env-file=.env",
      env: {
        NODE_ENV: "production",
        HOST: "127.0.0.1", // jangan diekspos langsung; hanya lewat nginx
        PORT: "4321",
      },
      max_memory_restart: "400M",
    },
  ],
};
