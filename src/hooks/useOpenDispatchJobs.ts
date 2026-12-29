import { useQueries } from "@tanstack/react-query";
import { fetchJobs, type DispatchJob, type DispatchTypeConfig } from "@services/dispatch";

/**
 * Jobs still open, of every kind given. `live` polls as often as the board
 * does; otherwise just often enough to keep a count honest.
 */
export function useOpenDispatchJobs(types: DispatchTypeConfig[], live: boolean) {
  const results = useQueries({
    queries: types.map((type) => ({
      // Same key as the board, so the two always agree
      queryKey: ["dispatch-jobs", type.key, "open"],
      queryFn: () => fetchJobs(type, true),
      refetchInterval: live ? 5_000 : 60_000,
    })),
  });
  return {
    jobs: results.flatMap((r) => (r.data as DispatchJob[] | undefined) ?? []),
    isLoading: results.some((r) => r.isLoading),
    isError: results.some((r) => r.isError),
  };
}
