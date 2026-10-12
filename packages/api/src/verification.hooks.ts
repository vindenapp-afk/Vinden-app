import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useApi } from "./ApiProvider";
import { requestVerification, getVerification } from "./verification";
import { workKeys } from "./works.hooks";

export const verificationKeys = {
  report: (postId: string) => ["verification", postId],
};

/** The verification report for a work. Non-suspense (a work may have none). */
export function useVerification(postId: string, enabled = true) {
  const client = useApi();
  return useQuery({
    queryKey: verificationKeys.report(postId),
    queryFn: () => getVerification(client, postId),
    enabled: enabled && !!postId,
    retry: false,
    refetchInterval: (query) =>
      ["pending", "processing"].includes(query.state.data?.status)
        ? 5000
        : false,
  });
}

/** Trigger a verification run for an own work. */
export function useRequestVerification(postId: string) {
  const client = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => requestVerification(client, postId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: verificationKeys.report(postId) });
      qc.invalidateQueries({ queryKey: workKeys.detail(postId) });
    },
  });
}
