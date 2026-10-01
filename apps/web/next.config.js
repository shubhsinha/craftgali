const path = require("node:path");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  /* Emits .next/standalone with only the modules actually reached. The root
     is the repository, not this package: the shared package sits beside it
     and has to be traced into the bundle. */
  output: "standalone",
  experimental: {
    outputFileTracingRoot: path.join(__dirname, "../../"),

    serverActions: {
      /*
       * Server actions refuse a request whose `origin` does not match the host,
       * which is what stops a CSRF. Behind a reverse proxy the host Next sees is
       * whatever the proxy forwarded, and if that does not line up every action
       * on the site fails with "Invalid Server Actions request" — sign-in
       * included. Set SERVER_ACTION_ORIGINS to a comma-separated host list if so.
       *
       * The body limit covers a listing's six photographs; the action forwards
       * the multipart body to the API untouched.
       */
      allowedOrigins: (process.env.SERVER_ACTION_ORIGINS ?? "")
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
      bodySizeLimit: "30mb",
    },
  },

  /* The shared package ships TypeScript source; Next compiles it in place. */
  transpilePackages: ["@craftgali/shared"],
};

module.exports = nextConfig;
