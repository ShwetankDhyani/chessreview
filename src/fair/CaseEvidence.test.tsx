import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Signals } from "./CaseEvidence";
import { comparison } from "./comparison";
import { evidence } from "./evidence";

it("renders an explanation when no games qualify for a rating comparison", () => {
  const { eligible } = comparison(evidence([]));
  const html = renderToStaticMarkup(<Signals data={eligible} />);
  expect(html).toContain("No games qualified");
  expect(html).not.toContain("NaN");
});
