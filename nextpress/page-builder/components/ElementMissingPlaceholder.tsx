// The builder's stand-in for a node whose element is not in the registry.
export default function ElementMissingPlaceholder({ elementId }: { elementId: string }) {
  return (
    <div role="status" className="rounded border border-yellow-300 bg-yellow-50 p-3 text-sm text-yellow-800">
      Element &quot;{elementId}&quot; is missing from the registry.
    </div>
  );
}
