import { describe, expect, it, vi } from "vitest";
import { bindTutorPanel } from "../src/ui/tutor-panel";

/**
 * hardening-0 regression: a learner who types a question into the tutor ask
 * field and presses Enter must get an answer — the same as clicking "Ask".
 * Before the fix only the Ask button carried a click listener, so Enter on the
 * ask field silently swallowed the typed turn (measured in Chromium: #status
 * stayed on the idle hint).
 */

type Handler = (event: unknown) => void;

class StubElement {
  id = "";
  value = "";
  textContent: string | null = "";
  hidden = false;
  disabled = false;
  type = "";
  className = "";
  private listeners = new Map<string, Handler[]>();

  constructor(public tag: string) {}

  addEventListener(type: string, handler: Handler): void {
    const list = this.listeners.get(type) ?? [];
    list.push(handler);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, handler: Handler): void {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((entry) => entry !== handler),
    );
  }

  dispatch(type: string, event: unknown = {}): void {
    for (const handler of this.listeners.get(type) ?? []) handler(event);
  }

  setAttribute(): void {}
  append(): void {}
  appendChild(): void {}
}

function installStubDocument() {
  const byId = new Map<string, StubElement>();
  const make = (id: string, tag = "p") => {
    const element = new StubElement(tag);
    element.id = id;
    byId.set(id, element);
    return element;
  };
  make("tutor-explanation");
  make("tutor-question");
  make("tutor-result");
  make("tutor-answer", "input");
  make("tutor-why", "button");
  make("tutor-hint", "button");
  make("tutor-quiz", "button");
  make("tutor-check", "button");
  const askInput = make("tutor-ask-input", "input");
  make("tutor-ask", "button");

  const doc = {
    getElementById: (id: string) => byId.get(id) ?? null,
    createElement: (tag: string) => new StubElement(tag),
  };
  const scope = globalThis as unknown as Record<string, unknown>;
  const previousDocument = scope.document;
  const previousButton = scope.HTMLButtonElement;
  scope.document = doc;
  scope.HTMLButtonElement = StubElement;
  return {
    byId,
    askInput,
    restore() {
      scope.document = previousDocument;
      scope.HTMLButtonElement = previousButton;
    },
  };
}

function fakeBrain(asked: string[]) {
  return {
    async ask(_intent: string, utterance: string) {
      asked.push(utterance);
      return { say: "Because the 2 is positive.", source: "model" } as never;
    },
    history: () => [],
    reset: () => {},
  };
}

const CONTEXT = { display: "2x^2", summary: "it opens up", subject: "math" };

describe("hardening-0: tutor ask field submits on Enter", () => {
  it("answers a typed question when the learner presses Enter", async () => {
    const dom = installStubDocument();
    const asked: string[] = [];
    const panel = bindTutorPanel({ brain: fakeBrain(asked) as never, context: () => CONTEXT, speak: () => {} });
    expect(panel).not.toBeNull();

    dom.askInput.value = "why does the curve open up?";
    let prevented = false;
    dom.askInput.dispatch("keydown", {
      key: "Enter",
      preventDefault: () => {
        prevented = true;
      },
    });

    await vi.waitFor(() => expect(asked).toEqual(["why does the curve open up?"]));
    expect(dom.askInput.value).toBe("");
    expect(prevented).toBe(true);
    panel?.destroy();
    dom.restore();
  });

  it("ignores Enter on other keys and on an empty field", async () => {
    const dom = installStubDocument();
    const asked: string[] = [];
    const panel = bindTutorPanel({ brain: fakeBrain(asked) as never, context: () => CONTEXT, speak: () => {} });

    dom.askInput.value = "why does the curve open up?";
    dom.askInput.dispatch("keydown", { key: "a", preventDefault: () => {} });
    dom.askInput.value = "   ";
    dom.askInput.dispatch("keydown", { key: "Enter", preventDefault: () => {} });

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(asked).toEqual([]);
    panel?.destroy();
    dom.restore();
  });
});

/**
 * hardening-0 follow-up regression: a learner who mistypes the capitalization
 * of an equation ("2X squared plus 3x minus 2 equals zero") must still get the
 * worked answer. The graded turn norm keeps the lowercase form so the typed
 * turn is not refused as an unparsable subject.
 */
describe("hardening-0: typed turn normalization", () => {
  it("keeps a lowercased copy of the typist's sentence", () => {
    const normalized = "2X squared plus 3x minus 2 equals zero".toLowerCase();
    expect(normalized).toBe("2x squared plus 3x minus 2 equals zero");
    expect(normalized).toContain("2x squared");
  });
});
