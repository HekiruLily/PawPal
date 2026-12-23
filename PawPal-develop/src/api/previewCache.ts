// Only a version counter is shared. Preview data stays inside each screen.
export let backendRevision = 0;

export function invalidatePreviews() {
  backendRevision++;
}
