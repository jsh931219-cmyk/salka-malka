import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  // 누끼 모델이 여러 코어를 쓰려면(SharedArrayBuffer) 페이지가 교차 출처 격리되어야 해요.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
        ],
      },
    ];
  },
  // 삭제한 환산 목록 페이지: 방문 기록이나 북마크로 들어와도 저울로 보냅니다.
  async redirects() {
    return [{ source: "/convert", destination: "/scale", permanent: false }];
  },
  // @imgly/background-removal uses client-side WASM/ONNX assets
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals = config.externals || [];
      config.externals.push("@imgly/background-removal");
    }
    return config;
  },
};

export default nextConfig;
