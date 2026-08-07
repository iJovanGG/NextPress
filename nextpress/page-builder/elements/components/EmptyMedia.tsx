// The canvas placeholder of a gallery or carousel with no images.
export default function EmptyMedia() {
  return (
    <div className="flex min-h-24 items-center justify-center rounded border border-dashed border-gray-300 bg-gray-50 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
      Pick images
    </div>
  );
}
