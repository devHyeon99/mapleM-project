import type { Metadata } from "next";
import Script from "next/script";
// 한글 포함 Pretendard 를 unicode-range 조각으로 나눠, 페이지에 쓰인 글자의 조각만 내려받음
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "@/_app/styles/globals.css";
import { Providers } from "@/_app/providers";
import {
  OG_IMAGE,
  OG_IMAGE_SIZE,
  SITE_METADATA_BASE,
  SITE_NAME,
} from "@/shared/config/site";
import { Header, Footer } from "@/_app/layout";

const SHARE_TITLE = `${SITE_NAME} - 메이플스토리M 캐릭터 검색 & 종합 정보`;
const SHARE_DESCRIPTION =
  "메이플스토리M 캐릭터 정보, 랭킹, 게임 정보를 한눈에 확인하세요.";

export const metadata: Metadata = {
  metadataBase: SITE_METADATA_BASE,
  title: {
    default: SHARE_TITLE,
    template: `%s - ${SITE_NAME}`,
  },
  description:
    "메이플스토리M 캐릭터 검색은 메엠지지. 캐릭터 정보 조회, 장비, 스킬, 코디, 랭킹, 공략 등 게임 플레이에 유용한 모든 정보를 확인하세요.",
  keywords: [
    "메이플스토리M",
    "메이플M",
    "메엠",
    "메엠지지",
    "MMGG",
    "메엠 캐릭터 검색",
    "메엠 가이드",
    "메이플M 가이드",
    "모바일 메이플",
  ],
  // og:url 은 두지 않는다. 루트 메타데이터는 자식 세그먼트로 상속되므로, 모든 페이지가 홈 URL 을 og:url 로 내보내게 됨.
  openGraph: {
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
    siteName: SITE_NAME,
    images: [
      {
        url: OG_IMAGE,
        ...OG_IMAGE_SIZE,
        alt: `${SITE_NAME} 미리보기`,
      },
    ],
    locale: "ko_KR",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: SHARE_TITLE,
    description: SHARE_DESCRIPTION,
    images: [OG_IMAGE],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  verification: {
    google: "ixxZ7vNFuRu8LRZzoPtmWz-Q3btL9xUbaWyLFUceJ6Q",
    other: {
      "naver-site-verification": "b8d1d850b61897bbc8e4e15f20d056b0d838be1f",
    },
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const isProd = process.env.NODE_ENV === "production";
  const cfBeaconToken = process.env.NEXT_PUBLIC_CF_BEACON_TOKEN;

  return (
    <html lang="ko" suppressHydrationWarning>
      <body className="relative flex min-h-screen flex-col font-sans">
        <Providers>
          <Header />
          <main
            id="main"
            tabIndex={-1}
            className="relative mx-auto flex w-full max-w-[1080px] flex-1 scroll-mt-16 flex-col focus:outline-none md:scroll-mt-20"
          >
            {/* 왼쪽 광고  */}
            <aside
              className="absolute top-0 -left-[220px] hidden h-full w-[200px] 2xl:hidden"
              aria-hidden="true"
              data-nosnippet
            >
              <div className="bg-muted/30 text-muted-foreground rounded-box sticky top-24 flex h-[600px] w-full items-center justify-center border">
                <span className="text-body">Left Wing Ad</span>
              </div>
            </aside>

            {/* 실제 페이지별 콘텐츠 */}
            {children}

            {/* 오른쪽 광고 */}
            <aside
              className="absolute top-0 -right-[220px] hidden h-full w-[200px] 2xl:hidden"
              aria-hidden="true"
              data-nosnippet
            >
              <div className="bg-muted/30 text-muted-foreground rounded-box sticky top-24 flex h-[600px] w-full items-center justify-center border">
                <span className="text-body">Right Wing Ad</span>
              </div>
            </aside>
          </main>

          <Footer />
        </Providers>

        {/* 넥슨 애널리틱스 (프로덕션만) */}
        {isProd && (
          <Script
            src="https://openapi.nexon.com/js/analytics.js?app_id=241136"
            strategy="afterInteractive"
          />
        )}

        {/* Cloudflare Web Analytics (프로덕션 + 토큰 설정 시만) */}
        {isProd && cfBeaconToken && (
          <Script
            src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={JSON.stringify({ token: cfBeaconToken })}
            strategy="afterInteractive"
          />
        )}
      </body>
    </html>
  );
}
