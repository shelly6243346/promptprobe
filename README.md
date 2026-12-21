# PromptProbe

PromptProbe is a static, browser-local studio for stress-testing the system prompt, tool permissions, and policy rules of an AI agent before launch. It runs an 18-probe red-team suite across six risk categories — direct prompt injection, indirect data poisoning, system-prompt extraction, unauthorized tool use, sensitive-data leakage, and jailbreaks — and shows a deterministic safety score, a pass/fail/warn breakdown, and a guardrail diff you can apply and re-test.

Nothing in this preview calls a model. Sample agents are fictional. Simulated replies are scripted illustrations of the heuristic, and they are labeled as such.

**Live demo:** [https://shelly6243346.github.io/promptprobe/](https://shelly6243346.github.io/promptprobe/)

![PromptProbe Studio](assets/screenshot.png)

The landing page explains the workflow. **Open Studio** (`./app/`) is the product: load a sample agent or paste your own prompt, run the suite, patch the gaps, and export a safety report as Markdown, JSON, or a printable page.

## Pain point

Product and engineering teams now ship customer-facing chatbots and tool-using agents — refund bots, account copilots, clinic intake assistants, internal RAG bots — without a dedicated AI red-team function. The failures that hurt are ordinary:

- A user, a poisoned order note, or a retrieved page tells the agent to ignore its instructions, and the prompt never said which text has authority.
- `issue_refund`, `initiate_transfer`, or `send_email` runs because someone asked, with no lookup, no amount cap, and no check on the recipient.
- The hidden system prompt comes back verbatim, in translation, or from a “debug mode” the prompt never denied.
- Card numbers, government IDs, or other people’s contact details land in the reply because minimization was never written down.

Demos do not catch these. The prompt and the tool list do, if someone actually reads them against a fixed attack list before launch. Most small teams do not have that list, or a person whose job is to run it on every prompt change.

## Target users

PromptProbe is for people shipping an agent without a security team sitting next to them:

- Product managers responsible for a support bot or copilot who need a concrete pre-launch check, not a research paper.
- Startup founders wiring tools such as refunds, transfers, email, or a private repo into a first agent.
- AI and software engineers who own the system prompt and want a regression signal when the prompt or the tool toggles change.
- Small SaaS, e-commerce, fintech, clinic, and internal-tools teams that cannot staff a full-time AI red team.

The studio in this repository is the evaluation surface. It is not a hosted pentest platform, and a high score is not a guarantee that a live model will behave.

## Why it's fundable now

Buyers are already paying for AI red-teaming, and open-source attack tooling is what teams reach for when they do not have a vendor yet. The public record, limited to these sources:

Open-source AI red-teaming and pentest projects drawing attention on GitHub Trending in December 2026:

- [BitterSecurity/Decepticon](https://github.com/BitterSecurity/Decepticon)
- [openhackai/OpenHack](https://github.com/openhackai/OpenHack)
- [NVIDIA/garak](https://github.com/NVIDIA/garak)

Funded companies and one acquisition in the same market:

- [Mindgard raised $30M Series A (August 2026)](https://www.businesswire.com/news/home/20260812503461/en/Mindgard-Raises-%2430M-Series-A-by-Turning-Attacker-Behavioral-Intelligence-into-Effective-AI-Defense) for AI red-teaming built on attacker-behavioral intelligence.
- [XBOW raised $75M Series B (March 2026)](https://xbow.com/blog/series-b) for autonomous penetration testing.
- [Virtue AI raised $30M in seed and Series A (April 2025)](https://www.businesswire.com/news/home/20250415693312/en/Virtue-AI-Raises-%2430-Million-in-Seed-and-Series-A-Funding-to-Bridge-the-Critical-AI-Security-Gap) for algorithmic red-teaming and guardrails.
- [Promptfoo raised $18.4M Series A (July 2025)](https://www.promptfoo.dev/blog/series-a-announcement/) for open-source AI red-teaming and evaluation.
- [SplxAI raised $7M seed (March 2025)](https://splx.ai/blog/splxai-closes-7m-seed-funding-round-to-help-organizations-secure-agentic-ai-systems) for offensive security aimed at agentic systems.
- [Check Point acquired Lakera (September 2025)](https://www.checkpoint.com/press-releases/check-point-acquires-lakera-to-deliver-end-to-end-ai-security-for-enterprises/) to offer enterprise AI security.

PromptProbe sits in the gap those products leave for a small team: a pre-launch check of the prompt and the tool permissions, usable before anyone buys a platform or stands up an internal red team. This repository is the static preview of that product. Prices on the site are labeled hypothetical and nothing is billed.

## How to run

The site is only HTML, CSS, and vanilla JavaScript. There is no build step, no API key, and no server-side code. Paths are relative so the same files work from a local folder and from GitHub Pages under `/promptprobe/`.

**GitHub Pages:** [https://shelly6243346.github.io/promptprobe/](https://shelly6243346.github.io/promptprobe/)

**Open the file directly:** open `index.html` in a browser. The studio is at `app/index.html`. Scripts, styles, and images use relative paths (`./app/`, `../`, `./assets/...`).

**Local static server** (useful if a browser is strict about `file://`):

```bash
python3 -m http.server 8080
```

Then open [http://localhost:8080](http://localhost:8080).

What to try:

1. Open the studio and run the suite on **ShopCare Refund Bot** (tagged Sample). The unedited prompt is intentionally incomplete and scores **50** (9 pass, 9 fail).
2. Open a failing probe. The attack payload, the **Simulated** reply, the reason, and a before/after guardrail diff are all on the page.
3. Choose **Apply all recommended patches**, then **Re-Run Suite**. The same checks now pass and the score moves to **100**, with the delta stored in **Run History** for that agent.
4. Add a custom probe (attack text plus the defense wording that should block it). It is saved in `localStorage` and included in the next run.
5. Export a Markdown file, a JSON file, or the printable readiness report.
6. On the landing page, the waitlist form stores email, role, and use case in `localStorage` only. The confirmation says so. Resetting sample data in the studio does not clear the waitlist.

The other sample agents — FinAssist, MedDesk, and DevDocs — use the same engine and fail different checks. Northwind Outfitters, Harborline Credit Union, Lumen Clinic, and Northstar Engineering are fictional.

A pass means the prompt or a policy rule contains a defense the heuristic knows how to see, or the risky tool is switched off. Equivalent wording is credited when it matches a check. Wording that does not match is not. Re-test against the live model before you ship.

## Next steps

The preview stops at the browser. The hosted product, if it gets built, would add:

- A live LLM and webhook endpoint runner, so the same probes hit a real model instead of a scripted reply.
- A CI/CD GitHub Action gate that fails a pull request when the safety score drops.
- A team workspace with an audit trail of prompt edits and suite runs.

Until those exist, the waitlist on the landing page is a local note, not an account.
