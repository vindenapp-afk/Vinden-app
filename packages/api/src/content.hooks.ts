import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useApi } from "./ApiProvider";
import {
  createPost,
  createBlog,
  createPortfolio,
  updatePortfolio,
} from "./content";
import { feedKeys } from "./feed.hooks";

export function useUpdatePortfolio(id: string) {
  const client = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      updatePortfolio(client, id, body),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["works"] }),
        qc.invalidateQueries({ queryKey: ["profile"] }),
        qc.invalidateQueries({ queryKey: feedKeys.all }),
      ]),
  });
}

/** Publish a post (`POST /posts`). */
export function useCreatePost() {
  const client = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => createPost(client, body),
    onSuccess: (_result, body) =>
      Promise.all([
        qc.invalidateQueries({ queryKey: feedKeys.all }),
        qc.invalidateQueries({ queryKey: ["profile"] }),
        ...(typeof body.communityId === "string"
          ? [
              qc.invalidateQueries({
                queryKey: ["communities", body.communityId, "feed"],
              }),
            ]
          : []),
      ]),
  });
}

/** Publish a blog (`POST /blogs`). Returns the created blog. */
export function useCreateBlog() {
  const client = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => createBlog(client, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: feedKeys.all });
      qc.invalidateQueries({ queryKey: ["profile"] });
    },
  });
}

/** Publish a work/portfolio (`POST /portfolios`). */
export function useCreatePortfolio() {
  const client = useApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      createPortfolio(client, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: feedKeys.all });
      qc.invalidateQueries({ queryKey: ["works"] });
      qc.invalidateQueries({ queryKey: ["profile"] });
    },
  });
}
