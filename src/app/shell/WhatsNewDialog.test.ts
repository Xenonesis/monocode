import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WhatsNewBody } from "./WhatsNewDialog";

describe("WhatsNewBody", () => {
  it("renders the version notes without the changelog heading", () => {
    const markup = renderToStaticMarkup(
      createElement(WhatsNewBody, { version: "0.1.25" }),
    );

    expect(markup).toContain("whats-new-md");
    expect(markup).toContain("What&#x27;s new in PulseCode 0.1.25");
    expect(markup).not.toContain("## [0.1.25]");
  });

  it("renders PulseCode 0.1.1+ previous vs current comparison split into Major and Minor changes", () => {
    const markup = renderToStaticMarkup(
      createElement(WhatsNewBody, {
        version: "0.1.3",
        previousVersion: "0.1.1",
      }),
    );

    expect(markup).toContain("v0.1.1");
    expect(markup).toContain("v0.1.3");
    expect(markup).toContain("Major changes");
    expect(markup).toContain("Minor changes &amp; fixes");
    expect(markup).toContain("Across 2 releases");
  });
});
