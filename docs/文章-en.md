# I maintain a project alone with AI. The human shows up exactly twice.

I maintain a somewhat unusual project: a character that is "grown" from an event log, lives on my machine, wakes up on its own, talks, and writes a diary.

It is not a big project, but there is a lot going on: a memory engine, channel adapters, a desktop body, a settings UI. All built by one person — me — plus a pile of AI sessions.

AI writes code fast. The hard part was never writing. It was the other three things:

- **Who owns it?** Before a change lands, who decides whether it should exist and how far it should go?
- **How do you prove it is right?** The AI says "fixed." Why should I believe it?
- **What happens when it breaks?** Where do we roll back to, who approved it, when did we notice?

This post is about my answer: an eight-stage process. Its one unusual rule is this —

**The human appears exactly twice.**

## Where the human appears

1. **Decide.** Does this get done, how risky is it, when? Usually one sentence.
2. **Release.** Merge or not, ship or not. Look at the evidence, tick two boxes.

Everything else is done by AI sessions: opening cards, implementation, gates, review, collecting the ticket, merging, rolling back.

The process is a document (S0–S7). Every AI session follows it. When I am away, the process keeps moving. When I come back, I read two screens.

## Eight stages, all of them files

| Stage | What happens | Human? |
|---|---|---|
| S0 Open | Set risk level, assign a card number | Decide |
| S1 Write the card | Files to touch / how to verify / risk / what is forbidden / what to review | No |
| S2 Implement | Code in an isolated worktree, one commit | No |
| S3 Gate | Tests, replay, zero dependencies, diff budget — all green | No |
| S4 Review | A different vendor's model reads a plain-text review packet and writes a ticket | No |
| S5 Merge | Release batch, merge, rollback point | Release |
| S6 Real device | Only when real channels are touched | Verify |
| S7 Ship | Version, tag, publish | Nod |

The stage names are not the point — plenty of tools have stages. The point is that **every stage produces a file, not a chat message**:

- The card is a file. The files you may touch are written on it; touching anything else gets rejected.
- The gate is a file. If it is red, you go back. "It feels done" does not count.
- The review ticket is a file. Three verdicts only: pass, note, block.
- The release batch is a file. Who approved, which card, whether the real-device check passed — all on paper.
- The ledger is a file. One line per decision, machine-readable.

Chat logs are lost, drift, and get re-litigated ("I remember you said…"). Files do not.

## Two designs that actually earn their keep

### 1. Review must cross vendors, and every BLOCK must be reproducible

The reviewer is a model from a **different vendor**. It sees one plain-text packet (card + gate + diff). No repo, no tools, no "please send more context."

This blocks a very common failure: the same model writes and reviews, and praises itself.

The sharper rule: **a review that says "there is a problem" must attach a command that reproduces it.** If the command does not reproduce, the BLOCK is downgraded to a NOTE.

That turns review from an opinion into evidence.

### 2. Because the human only shows up twice, the process must close its own loops

There is no "let me take a quick look" step. That forces two things:

- What should be automatic *is* automatic: gates, packet feeding, merges, ledger.
- What needs a human is a hard stop (L3 merge, release), not a casual question.

I have seen many AI workflows die on "waiting for confirmation": every step asks, the human gets tired, stops reading, and the process becomes theater.

## What it has caught

Once, a contributor opened a PR claiming two fixes. The process ran as usual: gate green, review ticket with zero BLOCKs, approved, merged.

The real-device check then surfaced a side effect. The rollback point was recorded in the batch file; one command took us back, and we recovered in ten minutes.

Another time, the reviewer filed a BLOCK with a reproduction command. I ran it first — genuinely red. Without the "must be reproducible" rule I would probably have skipped it, because the wording sounded like style advice.

**The value of a process is not how smart it is. It is that mistakes surface while they are still cheap.**

## What this is not

- Not "AI that writes better code" — there are enough of those.
- Not "fully automated" — the two human moments are deliberate.
- Not for everyone — solo developers with small projects who are willing to write cards.

## If you want it

I turned this into an open-source tool (BUSL 1.1: free for personal/internal use, no selling it as a competing product; automatic MIT in 2030):

**https://github.com/bychance6600/ai-flow**

```bash
node demo/run.mjs   # runs one card end-to-end in a temp dir: card → gate → review → merge
```

One card, from open to merged, in five minutes. If you also maintain a project alone with AI, try it — or tell me where it gets in the way.

---

*Written 2026-12-12. Project and people anonymized.*
