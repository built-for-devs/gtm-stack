import { defineJob, lastFullWeek } from "artemis-agent";

export default defineJob({
  name: "social-pipeline",
  skill: "social-pipeline",
  schedule: "weekly 4 10:00",
  tools: ["quiver.read", "quiver.saveArtifact", "quiver.saveContent"],
  timeoutSec: 300,
  hosted: true,
  pre: async (ctx) => {
    const { weekEnd } = lastFullWeek(ctx.now, ctx.timezone);
    const nextMonday = new Date(Date.parse(weekEnd) + 8 * 86_400_000).toISOString().slice(0, 10);
    return { draftsForWeekStarting: nextMonday };
  },
});
