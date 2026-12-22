import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Loaded at run time: its zip reader has an optional AWS import that the bundler cannot resolve.
  serverExternalPackages: ["exceljs"],
}

export default nextConfig
