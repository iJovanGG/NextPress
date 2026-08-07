// Turns a MinIO webhook body into the events the optimise worker reads.

export interface R2Event {
  bucket?: string;
  object: { key: string; size?: number };
}

interface MinioRecord {
  eventName?: string;
  s3?: { bucket?: { name?: string }; object?: { key?: string; size?: number } };
}

// MinIO form-encodes the key: a space is "+", which decodeURIComponent keeps.
function decodeKey(key: string): string {
  return decodeURIComponent(key.replace(/\+/g, " "));
}

export function convertEvent(body: {
  EventName?: string;
  Records?: MinioRecord[];
}): R2Event[] {
  const events: R2Event[] = [];

  for (const record of body.Records ?? []) {
    const object = record.s3?.object;
    if (!record.eventName?.startsWith("s3:ObjectCreated:") || !object?.key) {
      continue;
    }

    const bucket = record.s3?.bucket?.name;

    events.push({
      ...(bucket === undefined ? {} : { bucket }),
      object: {
        key: decodeKey(object.key),
        ...(object.size === undefined ? {} : { size: object.size }),
      },
    });
  }

  return events;
}
