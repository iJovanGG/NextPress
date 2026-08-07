import { describe, expect, it } from "vitest";
import { convertEvent } from "../../scripts/dev-media/convertEvent";

function record(key: string, size: number, eventName = "s3:ObjectCreated:Put") {
  return { eventName, s3: { bucket: { name: "media" }, object: { key, size } } };
}

describe("convertEvent", () => {
  it("makes one event per record and decodes the key with form rules", () => {
    const events = convertEvent({
      EventName: "s3:ObjectCreated:Put",
      Records: [
        record("2026%2F10%2Fmy+photo%2Foriginal.png", 10),
        record("2026%2F10%2Freport%2Foriginal.pdf", 20),
      ],
    });

    expect(events).toEqual([
      { bucket: "media", object: { key: "2026/10/my photo/original.png", size: 10 } },
      { bucket: "media", object: { key: "2026/10/report/original.pdf", size: 20 } },
    ]);
  });

  it("drops a record that is not an object-create event", () => {
    const events = convertEvent({
      Records: [
        record("a%2Fb.png", 1, "s3:ObjectRemoved:Delete"),
        record("c%2Fd.png", 2),
      ],
    });

    expect(events).toEqual([{ bucket: "media", object: { key: "c/d.png", size: 2 } }]);
  });

  it("gives no events for a body with no records", () => {
    expect(convertEvent({})).toEqual([]);
  });
});
