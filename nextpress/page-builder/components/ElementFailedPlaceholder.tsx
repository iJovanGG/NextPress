// The builder's stand-in for an element that failed. Production shows no
// detail, because an error message can hold internal details.
export default function ElementFailedPlaceholder({
  elementId,
  message,
}: {
  elementId: string;
  message?: string;
}) {
  const production = process.env.NODE_ENV === "production";

  return (
    <div role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">
      {production ? (
        "This element failed to render."
      ) : (
        <>
          <p className="font-medium">{elementId} failed to render.</p>
          {message && <p className="mt-1 break-words font-mono text-xs">{message}</p>}
        </>
      )}
    </div>
  );
}
