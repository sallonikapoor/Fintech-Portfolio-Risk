# Portfolio Risk Room

## Natural-language stress scenarios (local LLM setup)

On the **Stress Testing** page you can type a scenario in plain English ("Oil spikes 40% and tech sells off 15%"). A free, open-source model running on your machine turns it into a draft. The draft fills the custom-scenario builder, where you check it and click **Run**. The model only translates text into shocks: every P&L number comes from the risk engine, and nothing runs until you click Run. Nothing leaves your machine.

1. **Install Ollama** from https://ollama.com (the macOS/Windows app, or the Linux install script).
2. **Pull the default model** (Llama 3.2, 3B parameters, about 2 GB download):
   ```sh
   ollama pull llama3.2:3b
   ```
3. **Make sure Ollama is running.** Open the desktop app, or run `ollama serve`. It listens on `http://localhost:11434`.
4. Start the app as usual (`make dev`). No environment changes are needed for the defaults. The "Describe a scenario" box appears when the API can reach the model. If not, the box explains what's missing and the manual builder still works.

The first request after Ollama starts can take 10 to 30 s while the model loads. Later ones take about a second.

**Optional settings** (environment variables for the API; see `config/settings.example.env`):

| Variable | Default | Use |
| :-- | :-- | :-- |
| `LLM_MODEL` | `llama3.2:3b` | `llama3.1:8b` is noticeably more accurate on machines with 16 GB+ RAM (`ollama pull llama3.1:8b`). Any other pulled model works too. |
| `LLM_BASE_URL` | `http://localhost:11434/v1` | Any OpenAI-compatible server: Groq, OpenRouter, a vLLM server, etc. |
| `LLM_API_KEY` | empty | Bearer token for hosted servers. Not needed for Ollama. |
| `LLM_TIMEOUT_S` | `60` | Per-request timeout. |

Endpoints: `POST /api/stress/parse` (text → draft scenario, never run) and `GET /api/stress/parse/status`.

**Limits.** Small models make mistakes, so always check the numbers and signs before running. The API drops unknown factors and sectors, clamps extreme values (±100%, ±500 bp), fixes a single shock whose sign contradicts your wording, and flags assumed magnitudes. It can't catch every error in multi-shock text.
