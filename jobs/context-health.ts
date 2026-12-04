import { defineJob } from "artemis-agent";

export default defineJob({
  name: "context-health",
  skill: "context-health",
  schedule: "weekly 5 15:00",
  tools: ["quiver.read", "quiver.saveArtifact", "quiver.research"],
  timeoutSec: 240,
  hosted: true,
});
