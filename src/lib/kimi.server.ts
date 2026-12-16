import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

/** Kimi K3 via NVIDIA (chave do usuário). Reserva entre o Gemini e o gateway Lovable. */
export function createKimiModel() {
  const apiKey = process.env["NVIDIA_API_KEY"];
  if (!apiKey) return null;
  return createOpenAICompatible({
    name: "nvidia",
    baseURL: "https://integrate.api.nvidia.com/v1",
    apiKey,
  })(process.env["NVIDIA_MODEL"]?.trim() || "moonshotai/kimi-k3");
}
