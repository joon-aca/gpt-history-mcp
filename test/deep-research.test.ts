import { expect, test } from "bun:test";
import { linearize } from "../src/linearize.ts";

const marker = (name: string) => `\uE200cite\uE202${name}\uE201`;

const toolNode = (id: string, parent: string | null, widgetState: unknown) => ({
  parent,
  message: {
    author: { role: "tool" },
    create_time: 1790000000,
    content: { parts: [] },
    metadata: { chatgpt_sdk: { widget_state: widgetState } },
  },
});

const finished = JSON.stringify({
  status: "completed",
  report_message: {
    content: { parts: [`# Report\nWeb ${marker("a")} file ${marker("b")}unknown ${marker("c")}end`] },
    metadata: {
      content_references: [
        { type: "grouped_webpages", matched_text: marker("a"), alt: "([Docs](https://example.com/$&))" },
        { type: "file", matched_text: marker("b"), alt: null },
        { type: "sources_footnote", matched_text: " " },
      ],
    },
  },
});

test("includes a deep research report once, with citations resolved", () => {
  const conversation = {
    current_node: "t2",
    mapping: { t1: toolNode("t1", null, finished), t2: toolNode("t2", "t1", finished) },
  };

  expect(linearize(conversation)).toEqual([
    {
      role: "assistant",
      content: "# Report\nWeb ([Docs](https://example.com/$&)) file unknown end",
      create_time: 1790000000,
      kind: "deep_research_report",
    },
  ]);
});

test("skips unfinished or malformed widget state", () => {
  for (const state of [undefined, "not json", "null", JSON.stringify({ status: "in_progress" }), '{"report_message":{"content":{}}}']) {
    expect(linearize({ current_node: "t", mapping: { t: toolNode("t", null, state) } })).toEqual([]);
  }
});
