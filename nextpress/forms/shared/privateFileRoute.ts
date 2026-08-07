// The cpanel route that opens a private file of a form submission.
export function privateFileRoute(uploadId: string): string {
  return `/cpanel/uploads/form/${uploadId}`;
}
