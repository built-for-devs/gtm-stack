import { defineJob, productReposStatus } from "artemis-agent";

// Optional. Weekly: reads each product repo's README, docs and recent releases, and proposes
// context updates (new proof points, stale claims corrected) for a person to accept in Quiver.
// Jobs in this folder are not loaded. To turn it on, copy it into jobs/ (see RUNBOOK "Product
// repos"). Without product repos or a GitHub token it skips and says why.
export default defineJob({
  name: "product-sync",
  skill: "product-sync",
  schedule: "weekly 3 06:00",
  tools: ["quiver.read", "quiver.propose", "repo.read"],
  // Within Vercel Hobby's 300 s limit less the 40 s the agent keeps to finish cleanly (260).
  // On Pro or Enterprise, use up to 760.
  timeoutSec: 240,
  hosted: true,
  pre: (ctx) => {
    const status = productReposStatus(ctx.config);
    if (status.state !== "ready") return { skip: status.message };
    return {
      productRepos: status.repos,
      intent:
        "Keep Quiver context true to the product. For each product repo, read the README, the docs folder and the releases published since releasesSince. Propose context updates with propose_context_update only where the repo shows something context lacks (a shipped capability or a number for proofPoints) or contradicts (a stale claim to correct). Cite the file path or release tag as evidence. Propose nothing when context already matches.",
      releasesSince: new Date(ctx.now.getTime() - 7 * 24 * 3600 * 1000).toISOString().slice(0, 10),
    };
  },
});
