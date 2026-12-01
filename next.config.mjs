/** @type {import('next').NextConfig} */
const nextConfig = {
  // Prisma's engine-free client reads its query compiler .wasm from disk at
  // runtime, which Next.js file tracing does not pick up on its own.
  outputFileTracingIncludes: {
    "/**/*": ["./node_modules/.prisma/client/*.wasm"],
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
};

export default nextConfig;
