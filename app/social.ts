import type { Metadata } from "next";

// Next replaces the entire openGraph or twitter object when a page overrides it.
export function socialMetadata(title: string, description: string, url: string) {
  const image = "/og-studio.png";
  return {
    openGraph: {
      type: "website",
      url,
      siteName: "DollarGIF Studio",
      title,
      description,
      images: [{
        url: image,
        width: 1200,
        height: 630,
        alt: "DollarGIF Studio — Muse Video 2 and browser video editor",
      }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      creator: "@JoePro",
      images: [image],
    },
  } satisfies Metadata;
}
