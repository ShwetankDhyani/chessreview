export const path = "/chess-cheat-detection";
const root = "https://www.chessreview.org";
const url = root + path;
export const faq = [
  [
    "Can I check a Chess.com or Lichess player for free?",
    "Yes. Enter a public username, select bullet, blitz or rapid and choose up to 30 recent rated games. You can also paste completed PGN games. No account or payment is required.",
  ],
  [
    "Does high chess accuracy mean someone cheated?",
    "No. Familiar openings, direct threats and mistakes by an opponent can make the best move easy to find. Cheat Detect compares move quality with similarly rated opponents on the same site at the same speed and looks for repeated, wide gaps. Only the platform can investigate activity outside the board.",
  ],
  [
    "What does the 0–100 signal score mean?",
    "It shows how strongly the checked moves differ from matched opponents and which patterns recur. We leave out one game at a time to show how much the score changes. A platform closure is reported separately. The score cannot tell you the probability of cheating.",
  ],
  [
    "What does an engine match mean?",
    "A match means the player chose the first move Stockfish recommended. Top 3 includes any of its three leading moves. The report also compares mistakes, time pressure and accuracy across games.",
  ],
  [
    "Can Cheat Detect tell if an opponent was banned?",
    "After a scan you can check opponents’ public profiles for account closures, including fair-play closures. A closure is the platform's own decision and doesn't reveal which games were affected.",
  ],
  [
    "Can I use Cheat Detect during a live game?",
    "Use it after the game ends. Cheat Detect checks completed games only. The engine runs in your browser and pasted PGNs stay on your device.",
  ],
];
export const detectSeo = {
  title: "Free Chess Cheat Detector for Chess.com & Lichess | ChessReview",
  path,
  ogImage: "/cheat-detect.png",
  description:
    "Check up to 30 Chess.com or Lichess games for free. Compare Stockfish moves, accuracy and clock patterns, then replay standout positions. No sign-up.",
  jsonLd: {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        "@id": url + "#app",
        name: "ChessReview Cheat Detect",
        alternateName: "Free Chess Cheat Detector",
        url,
        image: root + "/cheat-detect.png",
        applicationCategory: "GameApplication",
        operatingSystem: "Web browser",
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        featureList: [
          "Chess.com and Lichess game analysis",
          "Stockfish top three move comparisons",
          "PGN import",
          "Move timing and accuracy analysis",
          "Interactive chess replay",
        ],
      },
      {
        "@type": "FAQPage",
        "@id": url + "#faq",
        mainEntity: faq.map(([name, text]) => ({
          "@type": "Question",
          name,
          acceptedAnswer: { "@type": "Answer", text },
        })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "ChessReview",
            item: root + "/",
          },
          { "@type": "ListItem", position: 2, name: "Cheat Detect", item: url },
        ],
      },
    ],
  },
};
