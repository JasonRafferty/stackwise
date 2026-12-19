# Stackwise

A phone-first quiz PWA for learning the roles around test automation: **system architecture, networking & DNS,
development, DevOps & CI/CD, infrastructure and software automation**.

- 300 hand-written seed questions (3 difficulties, role labels, "automation angle" notes) - work fully offline
- **Online:** type answers in your own words; AI marks them 0-2 and gives a short model answer
- AI runs through the **Codex CLI signed in with your ChatGPT account** - no API key or credit needed
- **Offline:** automatic multiple choice
- Spaced repetition daily review, Quick 10, topic + difficulty picker, weak-spots chart
- **Learn more:** simple explanation + diagram (15 hand-made, AI for the rest). Tell the AI what to change and it
  rewrites and saves it as your note
- AI generates new questions aimed at your weak spots and saves them for offline use
- 👎 removes a bad question

## Run locally

```sh
codex login              # once, sign in with your ChatGPT account
cp .env.example .env
npm install
npm run build && npm start      # http://localhost:3700
npm run dev                     # Vite on :5173 with API proxy
npm test                        # Playwright (runs without AI, in multiple-choice mode)
```

## Deploy (Mac mini)

```sh
ssh macmini
cd ~/apps/stackwise && git pull
docker compose -f compose.server.yml up -d --build
docker exec -it stackwise codex login --device-auth   # once: sign in with ChatGPT
```

Then add a public hostname `stackwise.jrapp.co.uk -> http://stackwise:80` to the existing jrapp Cloudflare tunnel.

Stack: React + Vite PWA, Hono on Node 24, built-in `node:sqlite`, Codex CLI (ChatGPT sign-in), Mermaid.
