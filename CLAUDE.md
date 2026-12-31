# Client GTM stack

This repo holds one client's scheduled jobs and agent config. Setup is in [RUNBOOK.md](RUNBOOK.md), and jobs are in [jobs/README.md](jobs/README.md). The client's marketing context, including author voices, lives in their Quiver workspace, not here.

Never read `.env` or ask for a key in chat. The person copies the key, then runs `npm run set-secret -- <VAR>` or lets you run it.

## Author voices

An author voice says how one named person writes. Before you draft, edit or review anything published under someone's name, read the company's voice with `get_context` and the author's voice with `get_author_voice`. Use the Quiver tools connected to this client's workspace. Call `get_author_voice` with no slug to list the voices.

**Pick the voice in this order:**

1. The one the person you're working with names.
2. The voice whose `name` matches the byline they give, ignoring case. If none matches, that author has no voice in Quiver: don't use the piece's saved voice, which belongs to the old byline.
3. The content piece's `authorVoice`. If Quiver has no voice with that slug, say so and go on to the next rule.
4. The voice whose `name` matches the piece's `author`, ignoring case.

If several could apply and it isn't clear which, ask. In an unattended run, use no author voice and say so.

**When the two voices disagree:**

- The company's rules win on facts, claims, names, spelling, punctuation and banned words.
- The author's voice wins on first person, sentence rhythm and structure.

**When there is no author voice to use:**

- **The author has no voice in Quiver:** use the company's `brandVoice`, say so, and offer to draft a voice from that person's own writing. Never borrow another author's voice.
- **No byline:** use `brandVoice` only.
- **Quiver has no `get_author_voice` tool or no `authorVoices` field:** use `brandVoice` and say so in one line.

To add or change a voice, propose it with `propose_context_update` (field `authorVoices`). A workspace member accepts or dismisses it on Quiver's **Context** page. Never accept it yourself, and never write a voice with `apply_context_update`, which skips that review. Don't keep voice files in this repo.
