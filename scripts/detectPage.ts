import { detectSeo, faq } from "../src/fair/discovery";
const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
export function renderDetectPage(html: string) {
  if (!html.includes("<!--detectHead-->")) return html;
  const { title, description, jsonLd, ogImage, path } = detectSeo;
  const origin = "https://www.chessreview.org";
  const url = origin + path;
  const meta = {
    description,
    robots: "index, follow, max-image-preview:large",
    "og:title": title,
    "og:description": description,
    "og:type": "website",
    "og:site_name": "ChessReview",
    "og:url": url,
    "og:image": origin + ogImage,
    "og:image:height": "630",
    "og:image:width": "1200",
    "og:image:alt":
      "Cheat Detect by ChessReview. A detective examines a chess knight.",
    "twitter:card": "summary_large_image",
    "twitter:title": title,
    "twitter:description": description,
    "twitter:image": origin + ogImage,
  };
  const tags = Object.entries(meta)
    .map(
      ([k, v]) =>
        "<meta " +
        (k.startsWith("og:") ? "property" : "name") +
        '="' +
        k +
        '" content="' +
        escape(v) +
        '">',
    )
    .join("\n");
  return html
    .replace(
      "<!--detectHead-->",
      [
        "<title>" + escape(title) + "</title>",
        tags,
        '<link rel="canonical" href="' + url + '">',
        '<script id="cr-page-jsonld-0" type="application/ld+json">' +
          JSON.stringify(jsonLd).replace(/</g, "\\u003c") +
          "</script>",
      ].join("\n"),
    )
    .replace(
      "<!--detectQuestions-->",
      faq
        .map(([q, a]) => "<h2>" + escape(q) + "</h2><p>" + escape(a) + "</p>")
        .join("\n"),
    );
}
